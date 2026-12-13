const {p,d,b2cResult}=require('./backend.cjs'),assert=require('node:assert/strict'),fs=require('fs')
const labels=['normal','rollback','lostReply','statusReplay','callbackReplay','amountMismatch','receiptMismatch','staleVersion','receiptCollision','competingStatus','missingPair','partialPair','wrongPair','wrongQuery','failureConflict','timeout','reviewReplay','competingSend','lateConflict','changedReplay']
async function test(i,m){
 const s=new p.MemoryPayoutStore(),key='payout-'+i,q='query-'+i,r='REF'+i,t=1800000000000+i,amount=1+(i*7919)%30000
 const ins={key,amountCents:amount*100,msisdn:'25471'+String(i%10000000).padStart(7,'0'),remarks:'Synthetic'}
 let sends=0
 const send=async()=>{sends++;return {kind:'accepted',conversationId:'conv'+i,originatorConversationId:key}}
 await p.preparePayout(s,'case'+i,ins,t)
 const dispatch=()=>p.sendPayout(s,key,send,t+1)
 if(m===17){const all=await Promise.allSettled([dispatch(),dispatch()]);assert.equal(all.filter(x=>x.status==='fulfilled').length,1)}
 else await dispatch()
 const report=(code=0)=>p.recordProviderReport(s,d.parseResultCallback(b2cResult(key,code,{TransactionReceipt:r,TransactionAmount:amount})),m===15?'timeout':'result',t+2)
 await report(m===14?1:0)
 if(m===4)await report()
 assert.equal(s.postings.length,0)
 await p.recordStatusRequested(s,key,q,t+3)
 const row=await s.get(key)
 const finish=(a=amount,b=r,id=q)=>p.recordStatusResult(s,d.parseResultCallback(b2cResult(id,0,{Amount:String(a),ReceiptNo:b,TransactionStatus:'Completed'})),t+4)
 const expected=[{key,account:'estate:case'+i,deltaCents:-100*amount},{key,account:'beneficiary:'+ins.msisdn,deltaCents:100*amount}]
 const reject=async fn=>{try{await fn()}catch(e){assert(e instanceof p.PayoutConflictError);return}assert.fail('expected conflict')}
 if(m===1||m===2){
  const settle=s.settle.bind(s)
  s.settle=async(...args)=>{if(m===2)await settle(...args);throw Error('interrupted')}
  try{await finish();assert.fail()}catch(e){assert.equal(e.message,'interrupted')}
  assert.equal((await s.get(key)).state,m===1?'result_reported':'confirmed')
  assert.deepEqual(s.postings,m===1?[]:expected);s.settle=settle
 }
 if(m===7){await p.recordStatusRequested(s,key,q+'b',t+5);await reject(()=>s.settle(row,r,t));assert.equal(s.postings.length,0);assert.equal(await finish(),undefined);return}
 if(m===8){
 const other={...row,key:key+'b',claimId:'other',statusQueryId:undefined,reported:undefined,state:'prepared',version:1}
 await s.create(other);await s.update(other.key,1,{...other,statusQueryId:q+'a',state:'submitted',version:2})
 await s.settle(await s.get(other.key),r,t);await reject(()=>finish());assert.equal(s.postings.length,2);assert.equal((await s.get(key)).state,'result_reported');return
 }
 if(m===13){assert.equal(await finish(amount,r,q+'x'),undefined);assert.equal(s.postings.length,0)}
 if([5,6,14,16].includes(m)){
 assert.equal((await finish(amount+(m===5?0.001:m===16?1:0),m===6?r+'x':r)).state,'review')
 if(m===16)assert.equal((await finish()).state,'review')
 assert.equal(s.postings.length,0);return
 }
 if(m===9){const pair=await Promise.all([finish(),finish()]);assert.equal(pair[0].version,pair[1].version)}
 else await finish()
 if(m===10)s.postings.length=0
 if(m===11||m===12){if(m===11)s.postings.pop();else s.postings[0].deltaCents--
 await reject(()=>finish());assert.equal(s.postings.length,m===11?1:2);return}
 if(m===19)assert.equal((await finish(amount+1)).state,'review')
 if([2,3,10].includes(m))await finish()
 if(m===18)await report(1)
 assert.equal((await s.get(key)).state,m===18||m===19?'review':'confirmed')
 await dispatch();assert.equal(sends,1);assert.deepEqual(s.postings,expected)
}
async function run(){
const n=Number(process.argv[2]),start=Number(process.argv[3]),count=Number(process.argv[4])
for(let m=start;m<start+count;m++){
 const time=performance.now()
 for(let j=0;j<n;j+=64)await Promise.all(Array.from({length:Math.min(64,n-j)},(_,k)=>test(m*1000000+j+k,m).catch(e=>{console.error(labels[m],j+k);throw e})))
 const result={suite:labels[m],passed:n,seconds:(performance.now()-time)/1000}
 console.log(JSON.stringify(result))
 fs.writeFileSync('results/'+labels[m]+'.json',JSON.stringify(result))
}}
run()
