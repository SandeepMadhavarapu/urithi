import {createHash,sign,verify} from 'node:crypto';
import {POLICY,fingerprint} from './policy.mjs';
import {evaluate} from './evidence.mjs';
const hash = b=>createHash('sha256').update(b).digest('hex');
const root = '0'.repeat(64);
// No names, raw documents, financial amounts or free-text reasons in receipts.
export function issue(bundle,trust,now,key,previous=root) {
  if (key.type !== 'private' || key.asymmetricKeyType !== 'ed25519' ||
      !/^[a-f0-9]{64}$/.test(previous)) throw Error('Bad checkpoint inputs');
  const c=bundle.claim;
  const result=evaluate(bundle,trust,now);
  if (result.reason.startsWith('INVALID')) throw Error('Reject malformed input before recording');
  const body = JSON.stringify([POLICY,previous,fingerprint(c),now,result.status,result.reason]);
  const signature = sign(null,Buffer.from(body),key).toString('hex');
  return {body,signature};
}
export function checkpoint(r) { return hash(JSON.stringify([r.body,r.signature])); }
export function verifyLog(rows,publicKey,trustedHead) {
  try {
    if (!Array.isArray(rows) || !rows.length || publicKey.type!=='public' ||
        publicKey.asymmetricKeyType!=='ed25519') return false;
    let head=root;
    for (const r of rows) {
      if (Object.keys(r).sort().join(',')!=='body,signature' ||
          typeof r.body!=='string' || r.body.length>512 ||
          typeof r.signature!=='string' || !/^[a-f0-9]{128}$/.test(r.signature) ||
          !verify(null,Buffer.from(r.body),publicKey,Buffer.from(r.signature,'hex'))) return false;
      const data=JSON.parse(r.body);
      if (data[0]!==POLICY || data[1]!==head) return false;
      head=checkpoint(r);
    }
    return head===trustedHead;
  } catch {return false;}
}

