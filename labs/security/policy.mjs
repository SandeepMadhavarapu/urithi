// Offline reference policy. Only consume trusted server snapshots, never browser state.
import {createHash, verify, KeyObject} from 'node:crypto';
export const DAY = 86400000;
export const POLICY = 'urithi.synthetic.v3';
const opaque = x => typeof x === 'string' && /^[a-f0-9]{32}$/.test(x);
const time = x => Number.isSafeInteger(x) && x > 0;
function exact(x, keys) {
  return x && Object.getPrototypeOf(x) === Object.prototype &&
    Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
}
const fields = ['id','estate','revision','subject','destination','amountCents','openedAt','noticeAt',
  'contacts','delivered','objection','identity','death','entitlement','destinationMatched',
  'risk','sim','checkedAt','priorSettlement'];
export function fingerprint(c) {
  return createHash('sha256').update(JSON.stringify([POLICY,...fields.map(k=>c[k])])).digest('hex');
}
export function signingBytes(c, reviewer, at, evidenceHash) {
  return Buffer.from(JSON.stringify(['review',fingerprint(c),reviewer,at,evidenceHash]));
}
export function gate(c,now) {
  if (!exact(c,fields) || !time(now) || ![c.id,c.estate,c.subject,c.destination].every(opaque)
      || !time(c.revision) || !time(c.amountCents) || !time(c.openedAt)
      || !time(c.noticeAt) || c.openedAt > c.noticeAt || c.noticeAt > now)
    return 'INVALID';
  if (c.amountCents > 3000000) return 'IN_PERSON';
  if (c.priorSettlement !== false) return 'SETTLEMENT_HOLD';
  if (![c.identity,c.death,c.entitlement,c.destinationMatched].every(x=>x===true))
    return 'EVIDENCE_HOLD';
  if (c.objection !== false || c.risk !== 'clear') return 'DISPUTE_OR_RISK';
  if (!time(c.contacts) || c.delivered !== c.contacts) return 'NOTICE_INCOMPLETE';
  // A response stamped exactly at the deadline still takes precedence.
  if (now-c.noticeAt <= 7*DAY) return 'NOTICE_OPEN';
  if (c.sim !== 'clear' || !time(c.checkedAt) || c.checkedAt > now ||
      now-c.checkedAt > 300000 || c.checkedAt-c.noticeAt <= 7*DAY)
    return 'RECHECK';
  return 'REVIEW';
}
const hold = reason => Object.freeze({status:'HOLD',reason});
export function decide(c, approvals, registry, now, evidenceHash) {
  try {
    const reason = gate(c,now);
    if (reason !== 'REVIEW') return hold(reason);
    if (!Array.isArray(approvals) || approvals.length !== 2) return hold('QUORUM');
    const seen = new Set();
    for (const a of approvals) {
      if (!exact(a,['reviewer','at','signature']) || !opaque(a.reviewer) ||
          !time(a.at) || a.at < c.checkedAt || a.at > now ||
          typeof a.signature !== 'string' || !/^[a-f0-9]{128}$/.test(a.signature))
        return hold('BAD_APPROVAL');
      const staff = registry.get(a.reviewer);
      if (staff?.active !== true || staff.role !== 'reviewer' ||
          !(staff.key instanceof KeyObject) || staff.key.type !== 'public' ||
          staff.key.asymmetricKeyType !== 'ed25519' || !opaque(staff.person) ||
          staff.person === c.subject || staff.caseId !== c.id)
        return hold('NOT_ASSIGNED');
      const key = staff.key.export({type:'spki',format:'der'}).toString('hex');
      if (seen.has(key) || seen.has(staff.person)) return hold('SEPARATION');
      seen.add(key); seen.add(staff.person);
      if (!verify(null,signingBytes(c,a.reviewer,a.at,evidenceHash),staff.key,Buffer.from(a.signature,'hex')))
        return hold('SIGNATURE');
    }
    return Object.freeze({status:'SIMULATION_ONLY',reason:'CHECKS_PASSED'});
  } catch { return hold('INVALID'); }
}

