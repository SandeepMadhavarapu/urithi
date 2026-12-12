// A single local database, one synthetic obligation per estate. No payment transport.
import {DatabaseSync} from 'node:sqlite';
import {fingerprint} from './policy.mjs';
import {bytes,digest,evaluate,valid,evidenceHash} from './evidence.mjs';
export const resultBytes=r=>bytes('result',r.token,r.snapshot,r.outcome,r.reference);
// Caller holds the write transaction. Shared by production-shaped simulation and history tests.
export function reserveRow(db,token,claim,snapshot,amount,auth){
  const old=db.prepare('SELECT snapshot,auth FROM jobs WHERE token=?').get(token);
  if(old) return old.snapshot===snapshot && old.auth===auth?'REPEAT':'CONFLICT';
  if(db.prepare('SELECT 1 FROM jobs WHERE claim=?').get(claim)) return 'CONFLICT';
  db.prepare("INSERT INTO jobs VALUES(?,?,?,'QUEUED',NULL,?,?)").run(token,claim,snapshot,amount,auth);
  return 'RESERVED';
}
const authHash=b=>digest(bytes('approved',evidenceHash(b.evidence),b.approvals.map(a=>a.signature).sort()));
export function openLedger(file,trust,clock=Date.now){
  const db=new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=15000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS jobs(
      token TEXT PRIMARY KEY, claim TEXT UNIQUE NOT NULL, snapshot TEXT NOT NULL,
      state TEXT NOT NULL CHECK(state IN ('QUEUED','UNCERTAIN','SETTLED','REVIEW')),
      receipt TEXT UNIQUE, amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 3000000), auth TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS disputes(token TEXT PRIMARY KEY) STRICT;
    CREATE TABLE IF NOT EXISTS postings(token TEXT NOT NULL,account TEXT NOT NULL,
      delta INTEGER NOT NULL, PRIMARY KEY(token,account)) STRICT;
    CREATE TABLE IF NOT EXISTS events(
      seq INTEGER PRIMARY KEY, token TEXT NOT NULL, action TEXT NOT NULL, at INTEGER NOT NULL
    ) STRICT;`);
  const find=t=>db.prepare('SELECT * FROM jobs WHERE token=?').get(t);
  const log=(t,a)=>db.prepare('INSERT INTO events(token,action,at) VALUES(?,?,?)').run(t,a,clock());
  function atomic(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const value=fn();db.exec('COMMIT');return value;}
    catch(err){db.exec('ROLLBACK');throw err;}
  }
  return {
    close:()=>db.close(),
    read:find,
    postings:()=>db.prepare('SELECT * FROM postings ORDER BY token,account').all(),
    object:estate=>atomic(()=>{
      if(typeof estate!=='string'||!/^[0-9a-f]{32}$/.test(estate)) throw Error('Invalid estate');
      const t=digest('urithi-estate-v1:'+estate);
      if(!db.prepare('INSERT OR IGNORE INTO disputes VALUES(?)').run(t).changes) return 'REPEAT';
      const row=find(t);
      if(row?.state==='QUEUED') db.prepare("UPDATE jobs SET state='REVIEW' WHERE token=?").run(t);
      const action=['SETTLED','UNCERTAIN'].includes(row?.state)?'LATE_DISPUTE':'DISPUTED';
      log(t,action);
      return action;
    }),
    history:()=>db.prepare('SELECT * FROM events ORDER BY seq').all(),
    // load must be synchronous, trusted, and local. Never fetch over a network under lock.
    reserve:load=>atomic(()=>{
      const b=load();
      const check=evaluate(b,trust,clock());
      if(check.status!=='SIMULATION_ONLY') return check;
      const token=digest('urithi-estate-v1:'+b.claim.estate);
      const snapshot=fingerprint(b.claim);
      if(db.prepare('SELECT 1 FROM disputes WHERE token=?').get(token)) return {status:'HOLD'};
      const status=reserveRow(db,token,b.claim.id,snapshot,b.claim.amountCents,authHash(b));
      if(status==='RESERVED') log(token,status);
      return {status,token};
    }),
    dispatch:(token,load)=>atomic(()=>{
      const row=find(token);
      if(!row || row.state!=='QUEUED') return {status:'NO_SEND'};
      const b=load();
      if(evaluate(b,trust,clock()).status!=='SIMULATION_ONLY' ||
         authHash(b)!==row.auth || fingerprint(b.claim)!==row.snapshot){
        db.prepare("UPDATE jobs SET state='REVIEW' WHERE token=?").run(token);
        log(token,'RECHECK_FAILED');
        return {status:'HOLD'};
      }
      // Commit uncertainty BEFORE exposing a simulated instruction. Never auto-resend.
      db.prepare("UPDATE jobs SET state='UNCERTAIN' WHERE token=?").run(token);
      log(token,'RECONCILE_REQUIRED');
      return {status:'SIMULATED_INSTRUCTION',token,snapshot:row.snapshot};
    }),
    reconcile:r=>atomic(()=>{
      if(!r || Object.keys(r).sort().join()!=='outcome,reference,signature,snapshot,token' ||
         ![r.token,r.snapshot,r.reference].every(x=>typeof x==='string' && /^[a-f0-9]{64}$/.test(x)) ||
         !['confirmed','failed'].includes(r.outcome) ||
         !valid(trust.provider,resultBytes(r),r.signature)) return 'REJECTED';
      const row=find(r.token);
      if(!row || row.snapshot!==r.snapshot) return 'REJECTED';
      if(row.state==='SETTLED'){
        if(row.receipt===r.reference && r.outcome==='confirmed') return 'REPEAT';
        log(r.token,'CONFLICT_AFTER_SETTLEMENT');
        return 'CONFLICT';
      }
      if(row.state!=='UNCERTAIN') return 'NO_CHANGE';
      if(r.outcome==='failed' || db.prepare('SELECT 1 FROM jobs WHERE receipt=?').get(r.reference)){
        db.prepare("UPDATE jobs SET state='REVIEW' WHERE token=?").run(r.token);
        log(r.token,'MANUAL_REVIEW');
        return 'REVIEW';
      }
      db.prepare("UPDATE jobs SET state='SETTLED',receipt=? WHERE token=?").run(r.reference,r.token);
      db.prepare("INSERT INTO postings VALUES(?,'ESTATE',?),(?,'RECIPIENT',?)")
        .run(r.token,-row.amount,r.token,row.amount);
      log(r.token,'SIMULATED_SETTLEMENT');
      return 'SETTLED';
    })
  };
}

