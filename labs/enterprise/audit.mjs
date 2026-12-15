// Verify signed exports. Never treat embedded keys as independent trust.
import { designation, plan } from './plan.mjs';
import { verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { check, digest, serial, parse, payoutKey } from './core.mjs';
export function audit(record, pin) {
  const { publicKeys: keys, trail, snapshot: state, designation: allocation } = record;
  check(digest(keys) === pin, 'Key digest mismatch');
  let prev = '',
    seq = 0;
  for (const { signature, ...event } of trail) {
    check(
      event.tenant === state.tenant &&
        event.seq === ++seq &&
        event.prev === prev &&
        verify(null, serial(event), keys[event.role], parse(signature)),
      'Chain invalid',
    );
    prev = digest(signature);
  }
  check(
    seq === state.version && prev === record.prev && trail.at(-1).after === digest(state),
    'Invalid endpoint',
  );
  check(digest(designation(state)) === digest(allocation));
  for (const role of ['Member', 'Wanjiru', 'Daniel', 'Reviewer', 'Supervisor']) {
    if (state.phase === 'Settled') check(state[role]);
    if (state[role])
      check(verify(null, serial([role, allocation]), keys[role], parse(state[role])));
  }
  if (state.phase === 'Settled') {
    const routes = plan(state.mode, true).routes;
    const scope = [state.tenant, state.id, state.revision];
    check(state.ledger.length === routes.length);
    routes.forEach((route, index) => {
      const leg = state.ledger[index];
      check(leg.to === route.to && leg.amount * 100 === route.cents && leg.sends === 1);
      check(leg.key === payoutKey(scope, route.to) && leg.receipt === 'R' + leg.key.slice(-12));
      check(leg.accounts.length === 2 && leg.accounts[0] === 'estate:' + state.id);
      check(leg.accounts[1] === 'beneficiary:' + leg.key);
      check(
        leg.entries.length === 2 &&
          leg.entries[0] === -route.cents &&
          leg.entries[1] === route.cents,
      );
    });
  }
  return seq;
}
if (process.argv[2] && process.argv[1].endsWith('audit.mjs')) {
  const data = JSON.parse(readFileSync(process.argv[2]));
  console.log(
    'PASS signed events:',
    audit(data, process.argv[3] || digest(data.publicKeys)),
    process.argv[3] ? 'pinned key set' : 'embedded keys only',
  );
}
