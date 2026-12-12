import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {fixture,NOW} from './fixtures.mjs';
import {evaluate} from './evidence.mjs';
import {openLedger} from './ledger.mjs';
if(!isMainThread){
  const {path,trust,bundle,barrier}=workerData;
  const ledger=openLedger(path,trust,()=>NOW);
  const signal=new Int32Array(barrier);
  parentPort.postMessage('ready');
  Atomics.wait(signal,0,0,20000);
  const replies=Array.from({length:8},()=>ledger.reserve(()=>bundle));
  ledger.close();
  parentPort.postMessage(replies);
}else{
  const {bundle,trust,result}=fixture();
  const load=()=>bundle;
  assert.equal(evaluate(bundle,trust,NOW).status,'SIMULATION_ONLY');
  const deny=(b,t=trust,now=NOW)=>assert.equal(evaluate(b,t,now).status,'HOLD');
  for(const e of bundle.evidence){
    deny(bundle,{...trust,revoked:new Set([e.serial])});
    deny({...bundle,evidence:bundle.evidence.filter(x=>x!==e)});
    deny({...bundle,evidence:bundle.evidence.map(x=>x===e?{...x,serial:'d'.repeat(32)}:x)});
  }
  deny(bundle,trust,NOW+299000);
  deny(bundle,{...trust,revocationFreshUntil:NOW-1});
  deny({...bundle,evidence:fixture({amountCents:1}).bundle.evidence});
  for(const patch of [{sim:'unknown'},{objection:true},{delivered:1},{risk:'pending'}]){
    const f=fixture(patch);
    deny(f.bundle,f.trust);
  }
  console.log('PASS | issuer binding, revocation, expiry, evidence completeness, notice and SIM holds');
  const dir=mkdtempSync(join(tmpdir(),'urithi-v2-'));
  const path=join(dir,'claims.db');
  let db=openLedger(path,trust,()=>NOW);
  try{
    const barrier=new SharedArrayBuffer(4);
    let ready=0;
    const batches=await Promise.all(Array.from({length:8},()=>new Promise((resolve,reject)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:{path,trust,bundle,barrier}});
      w.on('error',reject);
      w.on('message',msg=>{
        if(msg!=='ready') return resolve(msg);
        if(++ready===8){
          Atomics.store(new Int32Array(barrier),0,1);
          Atomics.notify(new Int32Array(barrier),0);
        }
      });
      w.on('exit',code=>{if(code) reject(Error('worker failed'));});
    })));
    const rows=batches.flat();
    assert.equal(rows.filter(r=>r.status==='RESERVED').length,1);
    assert.equal(rows.filter(r=>r.status==='REPEAT').length,63);
    const token=rows[0].token;
    console.log('PASS | 8 worker connections, 64 attempts, 1 reservation, 63 repeats');
    const competing=fixture({id:'f'.repeat(32)});
    const other=openLedger(path,competing.trust,()=>NOW);
    assert.equal(other.reserve(()=>competing.bundle).status,'CONFLICT');
    other.close();
    const instruction=db.dispatch(token,load);
    assert.equal(instruction.status,'SIMULATED_INSTRUCTION');
    db.close();
    db=openLedger(path,trust,()=>NOW);
    assert.equal(db.read(token).state,'UNCERTAIN');
    assert.equal(db.dispatch(token,load).status,'NO_SEND');
    const receipt=result(instruction);
    assert.equal(db.reconcile({...receipt,reference:'0'.repeat(64)}),'REJECTED');
    assert.equal(db.reconcile(result({...instruction,snapshot:'b'.repeat(64)})),'REJECTED');
    assert.equal(db.reconcile(competing.result(instruction)),'REJECTED');
    assert.equal(db.reconcile(receipt),'SETTLED');
    for(let i=0;i<10000;i++) assert.equal(db.reconcile(receipt),'REPEAT');
    assert.equal(db.reconcile(result(instruction,'failed')),'CONFLICT');
    assert.equal(db.history().filter(e=>e.action==='SIMULATED_SETTLEMENT').length,1);
    assert.equal(db.postings().length,2);
    assert.equal(db.postings().reduce((s,p)=>s+p.delta,0),0);
    assert.equal(db.postings()[1].delta,bundle.claim.amountCents);
    assert.equal(db.object(bundle.claim.estate),'LATE_DISPUTE');
    assert.equal(db.read(token).state,'SETTLED');
    console.log('PASS | balanced journal and late dispute escalation');
    console.log('PASS | competing case, reopen, no re-send, signed reconciliation, 10000 replays, 1 simulated settlement');
    for(const kind of ['revoked','objection','failed','stale']){
      let time=NOW;
      const local=openLedger(':memory:',trust,()=>time);
      const job=local.reserve(load);
      if(kind==='revoked') trust.revoked.add(bundle.evidence[0].serial);
      if(kind==='stale') time+=300001;
      const send=local.dispatch(job.token,()=>kind==='objection'?
        {...bundle,claim:{...bundle.claim,objection:true}}:bundle);
      if(kind==='failed') assert.equal(local.reconcile(result(send,'failed')),'REVIEW');
      else assert.equal(send.status,'HOLD');
      assert.equal(local.read(job.token).state,'REVIEW');
      assert.equal(local.dispatch(job.token,load).status,'NO_SEND');
      trust.revoked.clear();
      local.close();
    }
    console.log('PASS | pre-dispatch revocation, objection, stale evidence and failure require review');
  }finally{db.close();rmSync(dir,{recursive:true,force:true});}
}
