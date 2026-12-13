const {e,sim,p,d,b2cResult,CFG,a,v,crypto,simulatedLiveness,toPdfSafeText,rules}=require('./backend.cjs')
const F=require('./labs/family/family.js'),fs=require('node:fs'),ok=require('node:assert/strict')
const now=1800000000000,week=604800000,master=crypto.generateDataKey(),live=simulatedLiveness()
const {SupabasePayoutStore}=require('./adapters.cjs');const tests={ rules(i){
 const value=i*23,band=rules.classifyBalanceBand(value/100)
 ok.equal(band,!i?'unknown':value<=3000000?'le_30k':value<=20000000?'30k_to_200k':'gt_200k')
 const plan=rules.evaluateClaim({approx_balance_band:band,county:'Nairobi',has_will:['yes','no','unknown'][i%3],already_has_grant:i%2?'yes':'no',last_known_activity_date:i%4?'2026-01-01':'2022-01-01'},{asOfDate:new Date(Date.UTC(2026,10,1)+i)})
 ok.equal(plan.routed_to_ufaa,i%4===0);ok.equal(plan.effective_balance_band,i?band:null);return plan.routed_to_ufaa?'legacy':band
 },
 async identity(i){
 const match=i%2===0,t=now+i
 const result=await live.result('sim:case:face'+i,match?'28910455':'unknown'+i,t)
 ok.equal(result.status,match?'match':'no_match');ok.equal(result.data.faceHash,'face'+i)
 const record=sim.lookupDeathRecord('DR08491204',i%4<2?'21489834':'unknown'+i,t)
 ok.equal(record.outcome==='matched',i%4<2);return result.status+'-'+record.outcome
 },
 documents(i){
 const type=i%4,bytes=Buffer.from(['%PDF-1.7 ','%PDF-1.7 /JS ','unknown ','%PDF-1.7 '][type]+i)
 const out=v.validateUploadedBytes(bytes,type===3?'image/png':'application/pdf')
 ok.equal(out.valid,type===0)
 ok.equal(toPdfSafeText('Caf\u00e9 '+i),'Cafe '+i)
 return ['header','token','unknown','mismatch'][type]
 },
 daraja(i){
 const msisdn='07'+String(i).padStart(8,'0'),key='payment-'+i
 const amountCents=(1+i%30000)*100+(i%10===0?1:0)
 const make=()=>d.buildB2CRequest(CFG,{key,msisdn,amountCents,remarks:'Demo'})
 if(i%10===0){ok.throws(make,/whole shillings/);return 'fractionRejected'}
 const req=make();ok.equal(req.PartyB,'254'+msisdn.slice(1));ok.equal(req.Amount*100,amountCents);ok.equal(req.OriginatorConversationID,key);return 'built'
 },
 async storage(i){
 const key='demo-'+i,amount=i+1
 const db=new SupabasePayoutStore('https://local.invalid','demo',async(url,init)=>{
 ok(url.endsWith('/rpc/payout_cas'));ok.equal(init.method,'POST')
 const b=JSON.parse(init.body);ok.equal(b.p_expected,i);ok.equal(b.p_key,key);ok.equal(b.p_next.amountCents,amount)
 return {status:200,json:async()=>i%2?[]:[{key,claim_id:key,amount_cents:String(amount),version:i+1,state:'sending',events:[]}]}
 })
 const r=await db.update(key,i,{key,amountCents:amount,version:i+1,state:'sending'})
 if(i%2)ok.equal(r,undefined)
 else {ok.equal(r.amountCents,amount);ok.equal(r.claimId,key);ok.equal(r.version,i+1)}
 return i%2?'stale':'mapped'
 },

 async payouts(i){
 const store=new p.MemoryPayoutStore(),key='payment-'+i,q='query-id-'+i,r='SBX'+i,amt=i%30000+1,t=now+i
 const ins={key,amountCents:amt*100,msisdn:'254712345412',remarks:'Demo'}
 await p.preparePayout(store,'case'+i,ins,t)
 let sends=0
 const send=async()=>{sends++;return {kind:'accepted',conversationId:r,originatorConversationId:key}}
 await p.sendPayout(store,key,send,t)
 await p.sendPayout(store,key,send,t+1)
 ok.equal(sends,1)
 const cb=d.parseResultCallback(b2cResult(key,0,{TransactionReceipt:r,TransactionAmount:amt}))
 const report=await p.recordProviderReport(store,cb,'result',t+2)
 ok.equal(report.payout.state,'result_reported');ok.equal(store.postings.length,0)
 await p.recordStatusRequested(store,key,q,t+3)
 const mode=i%4,bad=mode===1||mode===2
 const answer=d.parseResultCallback(b2cResult(q,0,{TransactionStatus:'Completed',Amount:String(amt+(mode===1?1:0)),ReceiptNo:mode===2?r+'X':r}))
 for(let j=0;j<2;j++)ok.equal((await p.recordStatusResult(store,answer,t+4+j)).state,bad?'review':'confirmed')
 ok.deepEqual(store.postings.map(x=>x.deltaCents),bad?[]:[-100*amt,100*amt])
 return bad?'review':'confirmed'
 },
 vault(i){
 const b=Buffer.from('demo-'+i),x=crypto.envelopeEncrypt(b,master)
 ok.deepEqual(Buffer.from(crypto.envelopeDecrypt(x,master)),b)
 if(i%10===0){const tag=Buffer.from(x.authTagBase64,'base64');tag[0]^=1;ok.throws(()=>crypto.envelopeDecrypt({...x,authTagBase64:tag.toString('base64')},master));return 'alteredRejected'}
 return 'roundtrip'
 },
 async audit(i){
 const events=await a.sealAudit([{seq:0,at:now+i,actor:'system',action:'test',detail:String(i)}])
 if(i%2)events[0].detail+='X'
 ok.equal((await a.verifyAudit(events)).ok,i%2===0)
 return i%2?'alteredRejected':'valid'
 },
 claims(i){
 const t=now+i,mode=i%8,score=mode===0?84:85+i%16
 let c=e.newClaim({id:'UR-'+i,now:t,claimant:{name:'Demo',nationalId:'28910455',msisdn:'0712345412'},relationship:'child',balanceBand:'up_to_30k'})
 c=e.attachDeathRecord(c,sim.lookupDeathRecord('DR08491204','21489834',t))
 c=e.attachIdentity(c,sim.identityCheck('28910455',{faceHash:'face'+i,score},t),new Map())
 c=e.checkSimSwap(c,t-week+(mode===1?1:0),t)
 const submit=()=>e.submitClaim(c,{declarationAccepted:true,kin:[{id:'k',name:'Demo',relationship:'Aunt',msisdn:'0714800819'}],walletBalanceCents:mode===2?3000001:3000000-i,now:t})
 if(!mode){ok.throws(submit,/selfie/);return 'lowScore'}
 c=submit()
 if(mode<3){ok.equal(c.status,mode===1?'on_hold':'routed_in_person');return c.status}
 ok.equal(c.status,'family_notice')
 if(mode===3){ok.equal(e.recordKinResponse(c,'k','object','check',t+1).status,'on_hold');return 'objection'}
 if(mode===4){ok.throws(()=>e.closeNoticeWindow(c,t+week-1),/ended/);return 'early'}
 c=e.approve(e.closeNoticeWindow(c,t+week),'staff:a',t+week+1)
 ok.equal(c.status,'in_review')
 if(mode===5){ok.throws(()=>e.approve(c,'staff:a',t+week+2),/different/);return 'duplicateStaff'}
 ok.equal(e.approve(c,'staff:b',t+week+2).status,'approved');return 'approved'
 },
 family(i){
 let s=F.start(),x=i*7919%1050001
 const step=(type,data)=>s=F.step(s,{type,rev:s.rev,...data})
 step('edit',{...s.people[0],cents:x});step('edit',{...s.people[1],cents:1050000-x})
 if(i%2)step('mode',{mode:'nominate',id:'w'})
 const {held,proposed,errors}=F.result(s)
 ok.equal(errors.length,0);ok.equal(held.length,1);ok.equal(held[0].cents,450000);ok.equal(held[0].recipient,null)
 ok.equal(proposed.reduce((b,y)=>b+y.cents,0),1395000)
 ok(!proposed.some(y=>y.to===held[0].beneficiary||y.for.includes(held[0].beneficiary)))
 if(i%2)ok.deepEqual(proposed.map(y=>y.to),['w'])
 else for(const person of s.people.slice(0,2))ok.equal(proposed.find(y=>y.to===person.id)?.cents??0,person.cents)
 return s.mode
 },
}
async function run(name,n){
 const start=performance.now(),counts={}
 for(let i=0;i<n;){
 const ids=Array.from({length:Math.min(128,n-i)},(_,j)=>i+j)
 const out=await Promise.all(ids.map(async id=>{try{return await tests[name](id)}catch(err){console.error(name,id);throw err}}))
 for(const result of out)counts[result]=(counts[result]||0)+1
 i+=ids.length
 }
 const row={name,n,counts,seconds:+((performance.now()-start)/1000).toFixed(3),node:process.version}
 console.log(JSON.stringify(row))
 fs.writeFileSync(name+'.json',JSON.stringify(row,null,2))
}
run(process.argv[2],Number(process.argv[3]))

