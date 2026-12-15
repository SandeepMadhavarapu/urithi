import {adults,plan,designation} from './plan.mjs'
import {DatabaseSync} from 'node:sqlite'
import {generateKeyPairSync,randomBytes,sign,verify,createPublicKey} from 'node:crypto'
import {mkdirSync,existsSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {check,serial,attest,inspect,digest,lock,unlock,simulate,parse} from './core.mjs'
export const roles=['Member','Wanjiru','Daniel','Reviewer','Supervisor','Auditor'],tenants=['Acacia','Cedar']
export function choices(s,role){
 if(role==='Auditor'||s.phase==='Settled')return []
 if(s.phase==='Held')return role==='Supervisor'?['Reopen for fresh consent']:[]
 if(role==='Member')return [...(s.phase==='Draft'?['Submit family plan']:['Withdraw consent']),s.opted?'Stop updates':'Allow updates']
 if(['Wanjiru','Daniel'].includes(role))return s.phase==='Draft'?[]:[...(s[role]?['Withdraw consent']:['Consent']), 'Object']
 if(role==='Reviewer')return [...(s.phase==='Signed'?['Verify evidence']:[]),...(s.phase==='Checked'?['Recommend']:[]),'Place hold']
 if(role==='Supervisor')return s.phase==='Recommended'?['Countersign']:s.phase==='Authorized'?['Simulate payout']:[]
 return []
}
export function workspace(root,tenant){
 check(tenants.includes(tenant))
 const dir=join(root,tenant);mkdirSync(dir,{recursive:true})
 function secret(name,make){
 const f=join(dir,name)
 if(!existsSync(f)){check(!existsSync(join(dir,'cases.db')),'Missing key');writeFileSync(f,make(),{mode:0o600,flag:'wx'})}
 return readFileSync(f)
 }
 const key=secret('vault.key',()=>randomBytes(32))
 const keys=Object.fromEntries([...roles,'lab'].map(name=>{
 const priv=secret(name+'.pem',()=>generateKeyPairSync('ed25519').privateKey.export({format:'pem',type:'pkcs8'}))
 return [name,{priv,pub:createPublicKey(priv)}]
 }))
 const db=new DatabaseSync(join(dir,'cases.db'))
 db.exec('PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS record(id TEXT PRIMARY KEY,body TEXT);CREATE TABLE IF NOT EXISTS journal(seq INTEGER PRIMARY KEY,request TEXT UNIQUE,fp TEXT,body TEXT,sig TEXT);CREATE TABLE IF NOT EXISTS creds(actor TEXT PRIMARY KEY,body TEXT)')
 const get=()=>JSON.parse(db.prepare("select body from record where id='UR-1001'").get()?.body||'null')
 function audit(){
 let prev='',seq=0,last=null
 const trail=[]
 for(const row of db.prepare('select * from journal order by seq').all()){
 const e=JSON.parse(row.body)
 check(++seq===row.seq&&row.fp===e.fp&&row.request===e.request&&e.prev===prev&&e.tenant===tenant&&e.seq===seq&&verify(null,serial(e),keys[e.role].pub,parse(row.sig)),'Audit mismatch')
 prev=digest(row.sig);last=e.after;trail.push({...e,signature:row.sig})
 }
 check(last===digest(get()),'Snapshot mismatch')
 return {prev,trail}
 }
 function commit(s,role,action,request,fp,prev){
 s.version++
 db.prepare("insert or replace into record values('UR-1001',?)").run(JSON.stringify(s))
 const event={tenant,seq:s.version,role,action,request,fp,prev,after:digest(s),time:new Date().toISOString()}
 const sig=sign(null,serial(event),keys[role].priv).toString('base64url')
 db.prepare('insert into journal values(?,?,?,?,?)').run(s.version,request,fp,JSON.stringify(event),sig)
 }
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}}
 const scope=tenant+'/UR-1001'
 tx(()=>{if(!get()&&!db.prepare('select count(*) n from journal').get().n){
 const bytes=serial({subject:scope,type:'Synthetic registry extract',record:'DOC-401'})
 const evidence=attest(keys.lab.priv,{scope,issuer:'lab',type:'synthetic-record',issued:Date.now(),expires:Date.now()+86400000*90},bytes)
 commit({tenant,id:'UR-1001',phase:'Draft',version:0,mode:'grace',revision:1,opted:false,jobs:[],evidence,packet:lock(key,scope,bytes)},'lab','Case created','initial','seed','')
 }audit()})
 function inspectRecord(s){return inspect(keys.lab.pub,s.evidence,unlock(key,scope,s.packet),scope)}
 const payload=designation
 function proof(s,actor){return sign(null,serial([actor,payload(s)]),keys[actor].priv).toString('base64url')}
 function validate(s,actor){check(verify(null,serial([actor,payload(s)]),keys[actor].pub,parse(s[actor])),'Signature mismatch')}
 return {tenant,close:()=>db.close(),
 credential:role=>JSON.parse(db.prepare('select body from creds where actor=?').get(role)?.body||'null'),
 register:(role,value)=>db.prepare('insert into creds values(?,?)').run(role,JSON.stringify(value)),
 counter:(role,old,value)=>check(db.prepare('update creds set body=? where actor=? and body=?').run(JSON.stringify({...old,counter:value}),role,JSON.stringify(old)).changes===1),
 view(role){check(roles.includes(role));return tx(()=>{
 const s=get(),{trail,prev}=audit()
 return {tenant,role,id:s.id,version:s.version,revision:s.revision,mode:s.mode,allocation:plan(s.mode),phase:s.phase,actions:choices(s,role),opted:s.opted,checked:s.checked,ledger:s.ledger,head:prev,trail:trail.reverse(),jobs:s.jobs,signed:roles.filter(r=>s[r]),passkey:!!db.prepare('select actor from creds where actor=?').get(role)}
 })},
 export(role){check(role==='Auditor');return tx(()=>{const s=get();return {synthetic:true,...audit(),snapshot:s,designation:payload(s),publicKeys:Object.fromEntries(Object.entries(keys).map(([n,k])=>[n,k.pub.export({type:'spki',format:'pem'})]))}})},
 async act(role,{action,version,request,mode}){
 check(roles.includes(role)&&typeof request==='string'&&/^[a-z0-9-]{8,80}$/i.test(request))
 const fp=digest([scope,role,action,version,mode??null])
 const repeat=()=>{const x=db.prepare('select fp from journal where request=?').get(request);if(x)check(x.fp===fp,'Replay conflict');return !!x}
 const guard=s=>check(s.version===version&&choices(s,role).includes(action),'Stale revision or role denied')
 const before=get();audit();if(repeat())return 'Repeat';guard(before)
 let ledger
 if(action==='Simulate payout'){
 inspectRecord(before);for(const r of roles.slice(0,5))validate(before,r)
 ledger=await simulate(scope+':'+before.revision,plan(before.mode,true).routes)
 }
 return tx(()=>{
 const {prev}=audit(),s=get()
 if(repeat())return 'Repeat'
 guard(s)
 const cancel=()=>s.jobs.forEach(j=>{if(j.status==='Queued')j.status='Cancelled'})
 switch(action){
 case 'Submit family plan':plan(mode);s.mode=mode;s.Member=proof(s,role);s.phase='Family review';break
 case 'Consent':validate(s,'Member');s[role]=proof(s,role);if(s.Wanjiru&&s.Daniel)s.phase='Signed';break
 case 'Allow updates':s.opted=true;break
 case 'Stop updates':s.opted=false;cancel();break
 case 'Object':case 'Place hold':cancel();s.phase='Held';break
 case 'Withdraw consent':case 'Reopen for fresh consent':
 cancel();s.revision++;for(const r of roles)delete s[r];delete s.checked;s.phase='Draft';break
 case 'Verify evidence':for(const a of Object.keys(adults))validate(s,a);s.checked=inspectRecord(s);s.phase='Checked';break
 case 'Recommend':validate(s,'Member');inspectRecord(s);s.Reviewer=proof(s,role);s.phase='Recommended';break
 case 'Countersign':
 validate(s,'Member');validate(s,'Reviewer');inspectRecord(s);s.Supervisor=proof(s,role);s.phase='Authorized'
 if(s.opted)for(const channel of ['email','sms','print'])s.jobs.push({id:digest([scope,s.revision,channel]),channel,status:'Queued',rev:s.revision})
 break
 case 'Simulate payout':check(ledger?.length===plan(s.mode).routes.length);s.ledger=ledger;s.phase='Settled';break
 default:throw Error('Unknown action')
 }
 commit(s,role,action,request,fp,prev);return 'Recorded'
 })
 }}
}
