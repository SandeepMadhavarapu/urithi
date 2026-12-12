import {verify,createHash} from 'node:crypto';
import {decide,fingerprint,POLICY} from './policy.mjs';
export const roles=Object.freeze(['identity','death','authority','telecom']);
export const bytes=(label,...values)=>Buffer.from(JSON.stringify([POLICY,label,...values]));
export const digest=b=>createHash('sha256').update(b).digest('hex');
export function valid(key,body,sig){
  return key?.type==='public' && key.asymmetricKeyType==='ed25519' &&
    typeof sig==='string' && /^[a-f0-9]{128}$/.test(sig) &&
    verify(null,body,key,Buffer.from(sig,'hex'));
}
export const statement=(claim,role,e)=>bytes('attest',role,fingerprint(claim),
  e.serial,e.issued,e.expires,e.status);
export const evidenceHash=items=>digest(bytes('evidence',roles.map(role=>{
  const e=items.find(x=>x.role===role);
  return e?[role,e.serial,e.issued,e.expires,e.status,e.signature]:null;
})));
export function evaluate(bundle,trust,now){
  const hold=reason=>({status:'HOLD',reason});
  try {
    const {claim,approvals,evidence}=bundle;
    if(!Array.isArray(evidence)||evidence.length!==4) return hold('EVIDENCE');
    const decision=decide(claim,approvals,trust.staff,now,evidenceHash(evidence));
    if(decision.status!=='SIMULATION_ONLY') return decision;
    if(!Array.isArray(evidence)||evidence.length!==roles.length ||
       !(trust.revoked instanceof Set) || trust.revocationFreshUntil < now ||
       !Number.isSafeInteger(trust.revocationFreshUntil)) return hold('TRUST');
    const used=new Set();
    const include=key=>{
      const k=key.export({type:'spki',format:'der'}).toString('hex');
      if(used.has(k)) throw Error('Shared key');
      used.add(k);
    };
    include(trust.provider);
    for(const a of approvals) include(trust.staff.get(a.reviewer).key);
    for(const role of roles){
      const e=evidence.find(x=>x.role===role);
      const key=trust.issuers.get(role);
      if(!e || Object.keys(e).sort().join()!=='expires,issued,role,serial,signature,status' ||
         typeof e.serial!=='string' || !/^[a-f0-9]{32}$/.test(e.serial) ||
         trust.revoked.has(e.serial) || e.status!=='confirmed' ||
         !Number.isSafeInteger(e.issued) || !Number.isSafeInteger(e.expires) ||
         e.issued!==claim.checkedAt || e.expires<=now || e.expires-e.issued>300000 ||
         !valid(key,statement(claim,role,e),e.signature)) return hold('EVIDENCE');
      include(key);
    }
    return decision;
  }catch{return hold('INVALID_TRUST_OR_INPUT');}
}
