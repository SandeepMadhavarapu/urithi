import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openLedger,reserveRow} from './ledger.mjs';
import assert from 'node:assert/strict';

// Search all legal sequential orderings while respecting non-overlapping calls.
function linearizable(ops,winner=null){
  if(!ops.length) return true;
  return ops.some((o,i)=>{
    if(ops.some(p=>p.end<o.start)) return false;
    const expected=winner===null?'RESERVED':winner===o.arg?'REPEAT':'CONFLICT';
    return expected===o.result && linearizable(ops.filter((_,j)=>i!==j),winner??o.arg);
  });
}
const count=10000;
if(!isMainThread){
  const {path,id,buffer}=workerData;
  const sync=new Int32Array(buffer);
  const db=new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=15000; PRAGMA synchronous=NORMAL');
  const log=[];
  for(let i=0;i<count;i++){
    const arg=(id+i)%3===0?'B':'A';
    // Synchronize every 100 cases. The other calls can be disjoint.
    if(i%100===0){
      const slot=i/100;
      if(Atomics.add(sync,slot,1)===2) Atomics.notify(sync,slot);
      while(Atomics.load(sync,slot)<3){
        const value=Atomics.load(sync,slot);
        if(value<3 && Atomics.wait(sync,slot,value,15000)==='timed-out') throw Error('Worker timeout');
      }
    }
    const start=Number(process.hrtime.bigint()/1000n);
    db.exec('BEGIN IMMEDIATE');
    const result=reserveRow(db,String(i),String(i),arg,100,arg);
    db.exec('COMMIT');
    log.push({arg,start,end:Number(process.hrtime.bigint()/1000n),result});
  }
  db.close();
  parentPort.postMessage(log);
}else{
  const dir=mkdtempSync(join(tmpdir(),'urithi-history-'));
  const path=join(dir,'lab.db');
  openLedger(path,{}).close();
  const buffer=new SharedArrayBuffer(500*4);
  try{
    const traces=await Promise.all([0,1,2].map(id=>new Promise((ok,fail)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:{path,id,buffer}});
      w.on('message',ok);w.on('error',fail);
    })));
    assert(!linearizable([{arg:'A',start:1,end:2,result:'REPEAT'},{arg:'A',start:3,end:4,result:'RESERVED'}]));
    let overlap=0;
    for(let i=0;i<count;i++){
      const ops=traces.map(t=>t[i]);
      assert(linearizable(ops),JSON.stringify(ops));
      if(ops.some(a=>ops.some(b=>a!==b && a.start<b.end && b.start<a.end))) overlap++;
    }
    assert(overlap>0);
    if(process.argv.includes('--export')) writeFileSync('history-export.json',JSON.stringify(traces),{flag:'wx'});
    console.log('PASS | 10000 histories, 30000 SQLite reservation operations, '+overlap+' histories with observed overlap');
  }finally{rmSync(dir,{recursive:true,force:true});}
}
