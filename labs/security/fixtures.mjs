// Tests only. All keys are ephemeral. No secrets are serialized to disk.
import {generateKeyPairSync,sign} from 'node:crypto';
import {signingBytes,DAY} from './policy.mjs';
import {roles,statement,evidenceHash} from './evidence.mjs';
import {resultBytes} from './ledger.mjs';
export const NOW=1800000000000;
const key=()=>generateKeyPairSync('ed25519');
const id=n=>n.toString(16).padStart(32,'0');
const seal=(k,b)=>sign(null,b,k.privateKey).toString('hex');
export function fixture(patch={}){
  const provider=key(),staff=new Map(),issuers=new Map();
  const claim={id:id(1),estate:id(2),subject:id(3),destination:id(4),revision:1,
    amountCents:1450000,openedAt:NOW-10*DAY,noticeAt:NOW-8*DAY,contacts:2,delivered:2,
    objection:false,identity:true,death:true,entitlement:true,destinationMatched:true,
    risk:'clear',sim:'clear',checkedAt:NOW-1000,priorSettlement:false,...patch};
  const evidence=roles.map((role,i)=>{
    const k=key();
    issuers.set(role,k.publicKey);
    const e={role,serial:id(100+i),issued:claim.checkedAt,expires:claim.checkedAt+300000,status:'confirmed'};
    return {...e,signature:seal(k,statement(claim,role,e))};
  });
  const approvals=[10,11].map(n=>{
    const reviewer=id(n),k=key();
    staff.set(reviewer,{person:id(n+10),active:true,key:k.publicKey,caseId:claim.id,role:'reviewer'});
    return {reviewer,at:NOW,signature:seal(k,signingBytes(claim,reviewer,NOW,evidenceHash(evidence)))};
  });
  const trust={staff,issuers,provider:provider.publicKey,revoked:new Set(),revocationFreshUntil:NOW+300000};
  function result({token,snapshot},outcome='confirmed',reference='1'.repeat(64)){
    const r={token,snapshot,outcome,reference};
    return {...r,signature:seal(provider,resultBytes(r))};
  }
  return {trust,bundle:{claim,evidence,approvals},result};
}
