import {plan} from './plan.mjs'
import assert from 'node:assert/strict'
import {generateKeyPairSync,randomUUID,randomBytes} from 'node:crypto'
import {workspace} from './desk.mjs'
import {start} from './server.mjs'
import {audit} from './audit.mjs'
import {digest,lock,unlock,attest,inspect,simulate} from './core.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const dir=mkdtempSync(join(tmpdir(),'urithi-v2-'))
let db=workspace(dir,'Acacia')
const view=()=>db.view('Member')
const req=(action,mode)=>({action,mode,request:randomUUID(),version:view().version})
const act=(r,a,n)=>db.act(r,req(a,n))
const [m,r,s]=['Member','Reviewer','Supervisor']
const sample=Buffer.from('fixture'),key=randomBytes(32),{publicKey,privateKey}=generateKeyPairSync('ed25519')
const p=attest(privateKey,{scope:'A',issuer:'lab',type:'synthetic-record',issued:2,expires:10},sample)
inspect(publicKey,p,sample,'A',3)
for(const [bytes,scope,time] of [[sample,'B',3],[sample,'A',11],[Buffer.from('X'),'A',3]])assert.throws(()=>inspect(publicKey,p,bytes,scope,time))
const enc=lock(key,'A',sample)
assert.throws(()=>unlock(key,'B',enc))
assert.throws(()=>unlock(randomBytes(32),'A',enc))
await assert.rejects(act(s,'Submit family plan',30))
await assert.rejects(act(m,'Submit family plan',100))
const first=req('Allow updates')
await db.act(m,first);assert.equal(await db.act(m,first),'Repeat')
await assert.rejects(db.act(m,{...first,action:'Stop updates'}))
await assert.rejects(db.act(m,{...first,request:randomUUID()}))
async function approve(n){
 await act(m,'Submit family plan',n===33?'split':'grace');await act('Daniel','Consent');await assert.rejects(act(r,'Verify evidence'));await act('Wanjiru','Consent');await act(r,'Verify evidence');await act(r,'Recommend');await act(s,'Countersign')
}
await approve(70);assert.equal(view().jobs.length,3)
await act('Daniel','Object');await assert.rejects(act(s,'Simulate payout'))
await act(s,'Reopen for fresh consent');assert.equal(view().signed.length,0)
await approve(45);await act(m,'Withdraw consent');assert(view().jobs.every(j=>j.status==='Cancelled'))
await approve(33);await act(m,'Stop updates')
const race=await Promise.allSettled([act(s,'Simulate payout'),act(s,'Simulate payout')])
assert.equal(race.filter(x=>x.status==='fulfilled').length,1)
db.close();db=workspace(dir,'Acacia');assert.equal(view().phase,'Settled')
assert.deepEqual(view().ledger.map(x=>x.amount).sort((a,b)=>a-b),[3450,4500,6000])
assert.equal(view().allocation.protected[0].cents,450000)
assert(view().ledger.every(x=>x.to!=='n' && x.entries[0]+x.entries[1]===0))
await assert.rejects(act(s,'Simulate payout'))
assert.throws(()=>db.export(m))
const out=db.export('Auditor'),pin=digest(out.publicKeys)
audit(out,pin);out.snapshot.mode='grace';assert.throws(()=>audit(out,pin));db.close()
const app=await start(dir)
try{
const api=async(body,cookie='',origin=app.origin)=>fetch(app.origin+'/api',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
const code=[...app.codes].find(([,x])=>x.tenant==='Cedar'&&x.role===m)[0]
const res=await api({op:'login',code}),cookie=res.headers.get('set-cookie').split(';')[0],u=await res.json()
assert.equal(u.phase,'Draft')
for(const body of [{op:'export',csrf:u.csrf},{op:'read',csrf:u.csrf,tenant:'Acacia'},{op:'read',csrf:u.csrf,role:'Supervisor'},{op:'read'}])assert.equal((await api(body,cookie)).status,400)
assert.equal((await api({op:'read',csrf:u.csrf},cookie,'http://other.invalid')).status,400)
await api({op:'logout',csrf:u.csrf},cookie)
assert.equal((await api({op:'read',csrf:u.csrf},cookie)).status,400)
}finally{app.close();rmSync(dir,{recursive:true,force:true})}
console.log('PASS | document integrity, scope, expiry, vault, role enforcement, replay, consent reset, queue cancellation, competing writers, restart, audit, tenant separation, origin, CSRF, logout')
for(let i=0;i<10000;i++)await simulate('case-'+i,plan(i%2?'grace':'split',true).routes)
console.log('PASS | 10,000 synthetic family simulations, 20,000 payout instructions, duplicate sends and repeated status checks')
