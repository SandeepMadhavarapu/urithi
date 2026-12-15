// Own tenant snapshots and sign changes. Never accept a client-supplied identity.
import { adults, plan, designation } from './plan.mjs';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync, randomBytes, sign, verify, createPublicKey } from 'node:crypto';
import { mkdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  check,
  serial,
  attest,
  inspect,
  digest,
  lock,
  unlock,
  simulate,
  parse,
} from './core.mjs';
import { roles, choices } from './permissions.mjs';
export { roles, choices };
export const tenants = ['Acacia', 'Cedar'];

// DatabaseSync must not block the event loop waiting on another promise in this process.
// SQLite is still the authority across independent processes.
const writers = new Map();
async function serialize(path, work) {
  const previous = writers.get(path) || Promise.resolve();
  const pending = previous.then(work, work);
  writers.set(path, pending);
  try {
    return await pending;
  } finally {
    if (writers.get(path) === pending) writers.delete(path);
  }
}

export function workspace(root, tenant, onSend) {
  check(tenants.includes(tenant));
  // Only known tenant names may select a directory, signing keys and database.
  const dir = join(root, tenant);
  mkdirSync(dir, {
    recursive: true,
  });
  function secret(name, make) {
    const path = join(dir, name);
    if (!existsSync(path)) {
      check(!existsSync(join(dir, 'cases.db')), 'Missing key');
      writeFileSync(path, make(), {
        mode: 0o600,
        flag: 'wx',
      });
    }
    return readFileSync(path);
  }
  const key = secret('vault.key', () => randomBytes(32));
  const keys = Object.fromEntries(
    [...roles, 'lab'].map((name) => {
      const priv = secret(name + '.pem', () =>
        generateKeyPairSync('ed25519').privateKey.export({
          format: 'pem',
          type: 'pkcs8',
        }),
      );
      return [
        name,
        {
          priv,
          pub: createPublicKey(priv),
        },
      ];
    }),
  );
  const db = new DatabaseSync(join(dir, 'cases.db'));
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS record(id TEXT PRIMARY KEY, body TEXT);
    CREATE TABLE IF NOT EXISTS journal(
      seq INTEGER PRIMARY KEY, request TEXT UNIQUE, fp TEXT, body TEXT, sig TEXT
    );
    CREATE TABLE IF NOT EXISTS creds(actor TEXT PRIMARY KEY, body TEXT);
  `);
  const get = () =>
    JSON.parse(db.prepare("select body from record where id='UR-1001'").get()?.body || 'null');
  // Bind each signature to its predecessor and the latest snapshot to the signed tail.
  function audit() {
    let prev = '',
      seq = 0,
      last = null;
    const trail = [];
    for (const row of db.prepare('select * from journal order by seq').all()) {
      const event = JSON.parse(row.body);
      seq++;
      check(
        seq === row.seq &&
          row.fp === event.fp &&
          row.request === event.request &&
          event.prev === prev &&
          event.tenant === tenant &&
          event.seq === seq &&
          verify(null, serial(event), keys[event.role].pub, parse(row.sig)),
        'Audit mismatch',
      );
      prev = digest(row.sig);
      last = event.after;
      trail.push({
        ...event,
        signature: row.sig,
      });
    }
    const snapshot = get();
    check(
      last === digest(snapshot) && snapshot.tenant === tenant && snapshot.id === 'UR-1001',
      'Snapshot mismatch',
    );
    check(snapshot.version === seq);
    return {
      prev,
      trail,
    };
  }
  function commit(state, role, action, request, fp, prev) {
    state.version++;
    db.prepare("insert or replace into record values('UR-1001',?)").run(JSON.stringify(state));
    const event = {
      tenant,
      seq: state.version,
      role,
      action,
      request,
      fp,
      prev,
      after: digest(state),
      time: new Date().toISOString(),
    };
    const sig = sign(null, serial(event), keys[role].priv).toString('base64url');
    db.prepare('insert into journal values(?,?,?,?,?)').run(
      state.version,
      request,
      fp,
      JSON.stringify(event),
      sig,
    );
  }
  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const record = fn();
      db.exec('COMMIT');
      return record;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const scope = tenant + '/UR-1001';
  tx(() => {
    if (!get() && !db.prepare('select count(*) n from journal').get().n) {
      const bytes = serial({
        subject: scope,
        type: 'Synthetic registry extract',
        record: 'DOC-401',
      });
      const evidence = attest(
        keys.lab.priv,
        {
          scope,
          issuer: 'lab',
          type: 'synthetic-record',
          issued: Date.now(),
          expires: Date.now() + 86400000 * 90,
        },
        bytes,
      );
      commit(
        {
          tenant,
          id: 'UR-1001',
          phase: 'Draft',
          version: 0,
          mode: 'grace',
          revision: 1,
          opted: false,
          jobs: [],
          evidence,
          packet: lock(key, scope, bytes),
        },
        'lab',
        'Case created',
        'initial',
        'seed',
        '',
      );
    }
    audit();
  });
  function inspectRecord(state) {
    return inspect(keys.lab.pub, state.evidence, unlock(key, scope, state.packet), scope);
  }
  function applyAction(state, action, mode, role) {
    const cancel = () =>
      state.jobs.forEach((job) => {
        if (job.status === 'Queued') job.status = 'Cancelled';
      });
    switch (action) {
      case 'Submit family plan':
        plan(mode);
        state.mode = mode;
        state.Member = proof(state, role);
        state.phase = 'Family review';
        break;
      case 'Consent':
        validate(state, 'Member');
        state[role] = proof(state, role);
        if (state.Wanjiru && state.Daniel) state.phase = 'Signed';
        break;
      case 'Allow updates':
        state.opted = true;
        break;
      case 'Stop updates':
        state.opted = false;
        cancel();
        break;
      case 'Object':
      case 'Place hold':
        cancel();
        state.phase = 'Held';
        break;
      case 'Withdraw consent':
      case 'Reopen for fresh consent':
        cancel();
        // A new revision invalidates family consent and both staff approvals.
        state.revision++;
        for (const signer of roles) delete state[signer];
        delete state.checked;
        state.phase = 'Draft';
        break;
      case 'Verify evidence':
        for (const adult of Object.keys(adults)) validate(state, adult);
        state.checked = inspectRecord(state);
        state.phase = 'Checked';
        break;
      case 'Recommend':
        validate(state, 'Member');
        inspectRecord(state);
        state.Reviewer = proof(state, role);
        state.phase = 'Recommended';
        break;
      case 'Countersign':
        validate(state, 'Member');
        validate(state, 'Reviewer');
        inspectRecord(state);
        state.Supervisor = proof(state, role);
        state.phase = 'Authorized';
        if (state.opted)
          for (const channel of ['email', 'sms', 'print'])
            state.jobs.push({
              id: digest([scope, state.revision, channel]),
              channel,
              status: 'Queued',
              rev: state.revision,
            });
        break;
      default:
        throw Error('Unknown action');
    }
  }

  async function settle(role, version, request, fp, repeat, guard) {
    check(role === 'Supervisor');
    return serialize(dir, async () => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const { prev } = audit();
        const state = get();
        const known = repeat();
        // Only requests for the version that authorized this exact settlement can coalesce.
        if (state.phase === 'Settled') {
          check(version === state.version - 1 && state.ledger?.length > 0);
        } else {
          check(!known);
          guard(state);
          inspectRecord(state);
          for (const signer of [...Object.keys(adults), 'Reviewer', 'Supervisor']) {
            validate(state, signer);
          }
          const allocation = plan(state.mode, true);
          const identity = [tenant, state.id, state.revision];
          state.ledger = await simulate(identity, allocation.routes, onSend);
          check(state.ledger.length === allocation.routes.length);
          state.phase = 'Settled';
          commit(state, role, 'Simulate payout', request, fp, prev);
        }
        db.exec('COMMIT');
        return state.ledger;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    });
  }

  function proof(state, actor) {
    return sign(null, serial([actor, designation(state)]), keys[actor].priv).toString(
      'base64url',
    );
  }
  function validate(state, actor) {
    check(
      verify(null, serial([actor, designation(state)]), keys[actor].pub, parse(state[actor])),
      'Signature mismatch',
    );
  }
  return {
    tenant,
    close: () => db.close(),
    credential: (role) =>
      JSON.parse(db.prepare('select body from creds where actor=?').get(role)?.body || 'null'),
    register: (role, value) =>
      db.prepare('insert into creds values(?,?)').run(role, JSON.stringify(value)),
    counter: (role, old, value) =>
      check(
        db.prepare('update creds set body=? where actor=? and body=?').run(
          JSON.stringify({
            ...old,
            counter: value,
          }),
          role,
          JSON.stringify(old),
        ).changes === 1,
      ),
    view(role) {
      check(roles.includes(role));
      return tx(() => {
        const state = get(),
          { trail, prev } = audit();
        return {
          tenant,
          role,
          id: state.id,
          version: state.version,
          revision: state.revision,
          mode: state.mode,
          allocation: plan(state.mode),
          phase: state.phase,
          actions: choices(state, role),
          opted: state.opted,
          checked: state.checked,
          ledger: state.ledger,
          head: prev,
          trail: trail.reverse(),
          jobs: state.jobs,
          signed: roles.filter((signer) => state[signer]),
          passkey: !!db.prepare('select actor from creds where actor=?').get(role),
        };
      });
    },
    export(role) {
      check(role === 'Auditor');
      return tx(() => {
        const state = get();
        return {
          synthetic: true,
          ...audit(),
          snapshot: state,
          designation: designation(state),
          publicKeys: Object.fromEntries(
            Object.entries(keys).map(([name, keyPair]) => [
              name,
              keyPair.pub.export({
                type: 'spki',
                format: 'pem',
              }),
            ]),
          ),
        };
      });
    },
    async act(role, { action, version, request, mode }) {
      check(
        roles.includes(role) && typeof request === 'string' && /^[a-z0-9-]{8,80}$/i.test(request),
      );
      const fp = digest([scope, role, action, version, mode ?? null]);
      const repeat = () => {
        const record = db.prepare('select fp from journal where request=?').get(request);
        if (record) check(record.fp === fp, 'Replay conflict');
        return !!record;
      };
      const guard = (state) =>
        check(
          state.version === version && choices(state, role).includes(action),
          'Stale revision or role denied',
        );
      if (action === 'Simulate payout') {
        check(mode == null);
        return settle(role, version, request, fp, repeat, guard);
      }
      return tx(() => {
        const { prev } = audit(),
          state = get();
        if (repeat()) return 'Repeat';
        guard(state);
        applyAction(state, action, mode, role);
        commit(state, role, action, request, fp, prev);
        return 'Recorded';
      });
    },
  };
}
