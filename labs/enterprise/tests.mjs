// Exercise synthetic cases. Never use a persistent user database.
import { DatabaseSync } from 'node:sqlite';
import { plan } from './plan.mjs';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, randomBytes } from 'node:crypto';
import { workspace } from './desk.mjs';
import { start } from './server.mjs';
import { audit } from './audit.mjs';
import { digest, lock, unlock, attest, inspect, simulate } from './core.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'urithi-v2-'));
const sent = [];
await assert.rejects(simulate('fixture', [{ to: 'n', cents: 450000, for: ['n'] }]));
await assert.rejects(simulate('fixture', [{ to: 'g', cents: 1845000, for: ['n', 'g'] }]));

let db = workspace(dir, 'Acacia', (key) => sent.push(key));
const view = () => db.view('Member');
const req = (action, mode) => ({
  action,
  mode,
  request: randomUUID(),
  version: view().version,
});
const act = (role, action, mode) => db.act(role, req(action, mode));
const [member, reviewer, supervisor] = ['Member', 'Reviewer', 'Supervisor'];
const sample = Buffer.from('fixture'),
  key = randomBytes(32),
  { publicKey, privateKey } = generateKeyPairSync('ed25519');
const envelope = attest(
  privateKey,
  {
    scope: 'A',
    issuer: 'lab',
    type: 'synthetic-record',
    issued: 2,
    expires: 10,
  },
  sample,
);
inspect(publicKey, envelope, sample, 'A', 3);
for (const [bytes, scope, time] of [
  [sample, 'B', 3],
  [sample, 'A', 11],
  [Buffer.from('X'), 'A', 3],
])
  assert.throws(() => inspect(publicKey, envelope, bytes, scope, time));
const enc = lock(key, 'A', sample);
assert.throws(() => unlock(key, 'B', enc));
assert.throws(() => unlock(randomBytes(32), 'A', enc));
await assert.rejects(act(supervisor, 'Submit family plan', 30));
await assert.rejects(act(member, 'Submit family plan', 100));
const first = req('Allow updates');
await db.act(member, first);
assert.equal(await db.act(member, first), 'Repeat');
await assert.rejects(
  db.act(member, {
    ...first,
    action: 'Stop updates',
  }),
);
await assert.rejects(
  db.act(member, {
    ...first,
    request: randomUUID(),
  }),
);
async function approve(mode) {
  await act(member, 'Submit family plan', mode);
  await act('Daniel', 'Consent');
  await assert.rejects(act(reviewer, 'Verify evidence'));
  await act('Wanjiru', 'Consent');
  await act(reviewer, 'Verify evidence');
  await act(reviewer, 'Recommend');
  await act(supervisor, 'Countersign');
}
await approve('grace');
assert.equal(view().jobs.length, 3);
await act('Daniel', 'Object');
await assert.rejects(act(supervisor, 'Simulate payout'));
await act(supervisor, 'Reopen for fresh consent');
assert.equal(view().signed.length, 0);
await approve('grace');
await act(member, 'Withdraw consent');
assert(view().jobs.every((job) => job.status === 'Cancelled'));
await approve('split');
for (const role of ['Member', 'Daniel', 'Wanjiru', 'Reviewer', 'Auditor']) {
  await assert.rejects(act(role, 'Simulate payout'));
}
assert.equal(sent.length, 0);
await act(member, 'Stop updates');
const authorized = req('Simulate payout');
const peer = workspace(dir, 'Acacia', (key) => sent.push(key));
const callers = Array.from({ length: 25 }, (_, index) => {
  const writer = index % 2 ? peer : db;
  const request = index === 0 ? authorized : { ...authorized, request: randomUUID() };
  return writer.act(supervisor, request);
});
const responses = await Promise.all(callers);
for (const result of responses) assert.deepEqual(result, responses[0]);
const ledger = responses[0];
assert.equal(ledger.length, 3);
assert.deepEqual(ledger.map((leg) => leg.to).sort(), ['d', 'g', 'w']);
assert.deepEqual(
  sent,
  ledger.map((leg) => leg.key),
);
assert.equal(new Set(sent).size, 3);
assert.equal(view().trail.filter((event) => event.action === 'Simulate payout').length, 1);
for (const leg of ledger) {
  assert.deepEqual(leg.entries, [-leg.amount * 100, leg.amount * 100]);
  assert.deepEqual(leg.accounts, ['estate:UR-1001', 'beneficiary:' + leg.key]);
  for (const account of leg.accounts) assert.doesNotMatch(account, /(254|0)?[17]\d{8}/);
}
peer.close();
console.log(
  'PASS | 25 concurrent requests, two connections, identical results, 3 sends, 3 pairs, 0 for Peter',
);
console.log('PASS | no phone numbers in ledger accounts');
db.close();
db = workspace(dir, 'Acacia');
assert.equal(view().phase, 'Settled');
assert.deepEqual(await db.act(supervisor, authorized), ledger);
await assert.rejects(db.act(reviewer, { ...authorized, request: randomUUID() }));
await assert.rejects(db.act(supervisor, { ...authorized, version: 1 }));
assert.deepEqual(
  view()
    .ledger.map((item) => item.amount)
    .sort((left, right) => left - right),
  [3450, 4500, 6000],
);
assert.equal(view().allocation.protected[0].cents, 450000);
assert(view().ledger.every((item) => item.to !== 'n' && item.entries[0] + item.entries[1] === 0));
await assert.rejects(act(supervisor, 'Simulate payout'));
assert.throws(() => db.export(member));
const out = db.export('Auditor'),
  pin = digest(out.publicKeys);
audit(out, pin);
out.snapshot.mode = 'grace';
assert.throws(() => audit(out, pin));
db.close();
const faultDir = join(dir, 'rollback');
// Abort the journal insert after the case snapshot write. Neither may survive.
db = workspace(faultDir, 'Cedar');
await approve('grace');
const pending = req('Simulate payout');
const fault = new DatabaseSync(join(faultDir, 'Cedar', 'cases.db'));
fault.exec(`CREATE TRIGGER interrupt BEFORE INSERT ON journal
  BEGIN SELECT RAISE(ABORT, 'forced interruption'); END;`);
await assert.rejects(db.act(supervisor, pending), /forced interruption/);
fault.exec('DROP TRIGGER interrupt');
fault.close();
db.close();
db = workspace(faultDir, 'Cedar');
assert.equal(view().phase, 'Authorized');
assert.equal(view().ledger, undefined);
assert.equal(view().version, pending.version);
db.close();
const retryApp = await start(faultDir);
try {
  const { origin } = retryApp;
  const post = (body, cookie = '') =>
    fetch(origin + '/api', {
      method: 'POST',
      headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const code = [...retryApp.codes].find(
    ([, user]) => user.tenant === 'Cedar' && user.role === supervisor,
  )[0];
  const login = await post({ op: 'login', code });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const { csrf } = await login.json();
  const requests = Array.from({ length: 25 }, async () => {
    const response = await post({ ...pending, op: 'act', csrf, request: randomUUID() }, cookie);
    assert.equal(response.status, 200);
    return response.text();
  });
  const results = await Promise.all(requests);
  assert.equal(new Set(results).size, 1);
  const settled = JSON.parse(results[0]);
  assert.equal(settled.phase, 'Settled');
  assert.equal(settled.ledger.length, 1);
  assert.equal(settled.ledger[0].to, 'g');
  assert.equal(settled.ledger[0].amount, 13950);
  assert.equal(settled.ledger[0].sends, 1);
  assert.equal(settled.version, pending.version + 1);
  assert.deepEqual(settled.ledger[0].entries, [-1395000, 1395000]);
  console.log(
    'PASS | journal interruption, rollback, reopen, 25 identical HTTP responses, one nominated leg',
  );
} finally {
  retryApp.close();
}
const app = await start(dir);
try {
  const types = {
    '/': 'text/html',
    '/desk.css': 'text/css',
    '/ui.js': 'application/javascript',
  };
  for (const [path, type] of Object.entries(types)) {
    const response = await fetch(app.origin + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), type + '; charset=utf-8');
    const source = new TextDecoder('utf-8', { fatal: true }).decode(await response.arrayBuffer());
    assert.doesNotMatch(source, /[\u00c2\u00c3\ufffd]|\u00e2[\u0080\u20ac]/u);
  }
  for (const path of ['/Geist.woff2', '/Newsreader.ttf']) {
    const font = await fetch(app.origin + path);
    assert.equal(font.status, 200);
    assert.match(font.headers.get('content-type'), /^font\//);
    assert((await font.arrayBuffer()).byteLength > 0);
  }
  console.log('PASS | UTF-8 headers and served text');
  const api = async (body, cookie = '', origin = app.origin) =>
    fetch(app.origin + '/api', {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: cookie,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  const code = [...app.codes].find(
    ([, item]) => item.tenant === 'Cedar' && item.role === member,
  )[0];
  const res = await api({
      op: 'login',
      code,
    }),
    cookie = res.headers.get('set-cookie').split(';')[0],
    session = await res.json();
  assert.equal(session.phase, 'Draft');
  assert.equal(session.tenant, 'Cedar');
  assert.equal(session.ledger, undefined);
  assert(session.trail.every((event) => event.tenant === 'Cedar'));
  assert.equal(
    (
      await api(
        {
          op: 'act',
          csrf: session.csrf,
          request: randomUUID(),
          version: session.version,
          action: 'Countersign',
        },
        cookie,
      )
    ).status,
    400,
  );
  for (const body of [
    {
      op: 'export',
      csrf: session.csrf,
    },
    {
      op: 'read',
      csrf: session.csrf,
      tenant: 'Acacia',
    },
    {
      op: 'read',
      csrf: session.csrf,
      role: 'Supervisor',
    },
    {
      op: 'read',
    },
  ])
    assert.equal((await api(body, cookie)).status, 400);
  assert.equal(
    (
      await api(
        {
          op: 'read',
          csrf: session.csrf,
        },
        cookie,
        'http://other.invalid',
      )
    ).status,
    400,
  );
  await api(
    {
      op: 'logout',
      csrf: session.csrf,
    },
    cookie,
  );
  assert.equal(
    (
      await api(
        {
          op: 'read',
          csrf: session.csrf,
        },
        cookie,
      )
    ).status,
    400,
  );
} finally {
  app.close();
  rmSync(dir, {
    recursive: true,
    force: true,
  });
}
console.log(
  'PASS | document integrity, scope, expiry, vault, role enforcement, replay, consent reset',
);
console.log(
  'PASS | queue cancellation, competing writers, restart, audit, tenant separation, origin, CSRF, logout',
);
for (let i = 0; i < 10000; i++) {
  const routes = plan(i % 2 ? 'grace' : 'split', true).routes;
  const result = await simulate(['Acacia', 'case-' + i, 1], routes);
  for (const leg of result) {
    for (const account of leg.accounts) assert.doesNotMatch(account, /(254|0)?[17]\d{8}/);
  }
}
console.log(
  'PASS | 10,000 synthetic family simulations, 20,000 payout instructions, ' +
    'duplicate sends and repeated status checks',
);
