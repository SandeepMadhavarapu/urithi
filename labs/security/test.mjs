import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {gate,decide,DAY,signingBytes} from './policy.mjs';
import {issue,verifyLog,checkpoint} from './receipts.mjs';
const id=n=>n.toString(16).padStart(32,'0');
const pair=()=>generateKeyPairSync('ed25519');
const now=1800000000000;
const c={estate:id(61),id:id(1),subject:id(2),destination:id(3),revision:1,amountCents:3000000,
  openedAt:now-9*DAY,noticeAt:now-8*DAY,contacts:2,delivered:2,objection:false,
  identity:true,death:true,entitlement:true,destinationMatched:true,risk:'clear',
  sim:'clear',checkedAt:now-2000,priorSettlement:false};
const keys=[pair(),pair()], audit=pair();
const registry=new Map(keys.map((k,i)=>[id(i+5),{person:id(i+10),caseId:c.id,
  active:true,role:'reviewer',key:k.publicKey}]));
function approve(i,k=keys[i],at=now) {
  const reviewer=id(i+5);
  return {reviewer,at,signature:sign(null,signingBytes(c,reviewer,at),k.privateKey).toString('hex')};
}
const approvals=[approve(0),approve(1)];
const run=(patch={},a=approvals,r=registry)=>decide({...c,...patch},a,r,now);
assert.equal(run().status,'SIMULATION_ONLY');
let holds=0;
function deny(d) {assert.equal(d.status,'HOLD'); holds++;}
for(const key of Object.keys(c)) deny(run({[key]:undefined}));
for(const patch of [{id:id(20)},{revision:2},{destination:id(21)},{amountCents:1},
  {amountCents:0},{amountCents:1.1},{amountCents:3000001},{amountCents:NaN},
  {sim:'unknown'},{sim:'recent'},{checkedAt:now+1},{checkedAt:now-300001},
  {noticeAt:now-7*DAY},{contacts:0,delivered:0},{delivered:1},{risk:'pending'},
  {objection:true},{identity:false},{death:false},{entitlement:false},
  {destinationMatched:false},{priorSettlement:true},{unexpected:'extra'}]) deny(run(patch));
for(const a of [[],[approve(0)],[approve(0),approve(0)],[approve(0),approve(1,keys[0])],
  [approve(0),approve(1,keys[1],now+1)],[approve(0),approve(1,keys[1],now-2001)]]) deny(run({},a));
for(const patch of [{active:false},{caseId:id(80)},{role:'observer'},{person:c.subject},
  {person:id(10)},{key:keys[0].publicKey}]) {
  const r=new Map(registry);
  r.set(id(6),{...r.get(id(6)),...patch});
  deny(run({},approvals,r));
}
console.log('PASS | dual approval positive control and',holds,'negative decisions');
// Exhaustive finite cross-product. Oracle uses indices instead of policy implementation.
let cases=0, eligible=0;
for(let mask=0;mask<1024;mask++)
for(const value of [1,2,99,100,500,1500,9999,25000,900000,1500000,2999998,2999999,3000000,3000001,0,-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER])
for(const age of [0,DAY,6*DAY,7*DAY-1,7*DAY,7*DAY+1,7*DAY+300000,7*DAY+300001,8*DAY,9*DAY])
for(const freshness of [0,1,299999,300000,300001,-1]) {
  const x={...c,amountCents:value,noticeAt:now-age,checkedAt:now-freshness,
    identity:!(mask&1),death:!(mask&2),destinationMatched:!(mask&4),
    entitlement:!(mask&8),objection:!!(mask&16),priorSettlement:!!(mask&32),
    sim:mask&64?'unknown':'clear',risk:mask&128?'pending':'clear',
    contacts:mask&256?0:2,delivered:mask&512?1:2};
  const expected=mask===0 && Number.isInteger(value) && value>=1 && value<=3000000 &&
    (freshness>=0 && freshness<=300000) && age-freshness>7*DAY;
  assert.equal(gate(x,now)==='REVIEW',expected);
  cases++; if(expected) eligible++;
}
console.log('PASS |',cases,'pre-review combinations |',eligible,'eligible for review');
import {fixture} from './fixtures.mjs';
const {bundle,trust}=fixture();
const first=issue({...bundle,approvals:[]},trust,now,audit.privateKey);
const last=issue(bundle,trust,now,audit.privateKey,checkpoint(first));
const head=checkpoint(last);
assert.equal(JSON.parse(first.body)[4],'HOLD');
assert.equal(JSON.parse(last.body)[4],'SIMULATION_ONLY');
assert(verifyLog([first,last],audit.publicKey,head));
for(const rows of [[],[first],[last],[last,first],[first,first,last],
  [first,{...last,body:last.body+' '}],[{...first,signature:last.signature},last]])
  assert(!verifyLog(rows,audit.publicKey,head));
assert(!verifyLog([first,last],pair().publicKey,head));
assert(!first.body.includes(bundle.claim.subject));
console.log('PASS | signed receipts, trusted head, order, truncation, key and integrity checks');


