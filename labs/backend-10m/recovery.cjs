const {p,d,b2cResult}=require('./backend.cjs')
const assert=require('node:assert/strict')
async function probe(){
const s=new p.MemoryPayoutStore(),key='payment-test',t=1800000000000
await p.preparePayout(s,'case-test',{key,amountCents:100,msisdn:'254712345412',remarks:'Demo'},t)
await p.sendPayout(s,key,async()=>({kind:'accepted',conversationId:'test',originatorConversationId:key}),t)
await p.recordStatusRequested(s,key,'query-test',t+1)
const r=d.parseResultCallback(b2cResult('query-test',0,{TransactionStatus:'Completed',Amount:'1',ReceiptNo:'SBX123456'}))
const post=s.post.bind(s)
s.post=async()=>{throw Error('synthetic write interruption')}
await assert.rejects(p.recordStatusResult(s,r,t+2),/synthetic write interruption/)
s.post=post
const replay=await p.recordStatusResult(s,r,t+3)
console.log('After interrupted posting and status replay:',replay.state,'ledger entries:',s.postings.length)
if(replay.state==='confirmed'&&s.postings.length!==2){console.log('FAIL | Confirmed without balanced postings');process.exitCode=1}
}
probe()
