import {prepare} from './providers.mjs'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {workspace,roles,tenants} from './desk.mjs'
import {check,rand,assertion,registration,digest} from './core.mjs'
import {spawn} from 'node:child_process'
export function start(dir){
 const desks=new Map(tenants.map(t=>[t,workspace(dir,t)]))
 const codes=new Map(),sessions=new Map(),challenges=new Map()
 for(const [tenant,desk] of desks)for(const role of roles)codes.set(rand().slice(0,18),{tenant,desk,role})
 let origin=''
 const server=createServer(async(req,res)=>{
 res.setHeader('Content-Type','application/json')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=x=>res.end(JSON.stringify(x))
 try{
 check('http://'+req.headers.host===origin&&req.headers['sec-fetch-site']!=='cross-site')
 if(req.method==='GET'&&['/','/ui.js'].includes(req.url)){
 res.setHeader('Content-Type',req.url==='/'?'text/html; charset=utf-8':'text/javascript; charset=utf-8')
 return res.end(readFileSync(new URL(req.url==='/'?'index.html':'ui.js',import.meta.url)))}
 check(req.method==='POST'&&req.url==='/api'&&req.headers.origin===origin&&req.headers['content-type']==='application/json')
 let b='';for await(const c of req){b+=c;check(b.length<=12000)}
 const x=JSON.parse(b),now=Date.now(),op=x.op
 for(const map of [sessions,challenges])for(const [id,v] of map)if(v.exp<=now)map.delete(id)
 const token=(req.headers.cookie||'').match(/(?:^|; *)ud=([\w-]+)/)?.[1]
 function login(u){
 const id=rand(),csrf=rand()
 sessions.delete(token)
 sessions.set(id,{...u,csrf,exp:now+900000})
 res.setHeader('Set-Cookie','ud='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=900')
 return send({csrf,...u.desk.view(u.role)})
 }
 function issue(user,kind){
 check(challenges.size<128)
 const challenge=rand()
 challenges.set(challenge,{user,kind,exp:now+60000,token})
 return send({challenge,kind,handle:digest([user.tenant,user.role]),label:user.tenant+' '+user.role,id:user.desk.credential(user.role)?.id})
 }
 if(op==='login'){
 const u=codes.get(x.code);check(u,'Invalid access code')
 return u.desk.credential(u.role)?issue(u,'get'):login(u)
 }
 if(op==='finish'){
 const c=challenges.get(x.challenge);challenges.delete(x.challenge);check(c&&c.token===token)
 const {user:u}=c
 if(c.kind==='create'){
 const current=sessions.get(token)
 check(current&&current.csrf===x.csrf&&current.role===u.role&&current.tenant===u.tenant)
 u.desk.register(u.role,registration(x.proof,origin,x.challenge))
 for(const [k,v] of sessions)if(v.role===u.role&&v.tenant===u.tenant)sessions.delete(k)
 for(const [k,v] of challenges)if(v.user.role===u.role&&v.user.tenant===u.tenant)challenges.delete(k)
 return send({registered:true})
 }
 const old=u.desk.credential(u.role)
 u.desk.counter(u.role,old,assertion(old,x.proof,origin,x.challenge));return login(u)
 }
 const u=sessions.get(token)
 check(u&&x.csrf===u.csrf,'Sign in again')
 check(!('tenant' in x||'role' in x||'id' in x))
 if(op==='logout'){sessions.delete(token);return send({})}
 if(op==='enroll'){check(!u.desk.credential(u.role));return issue(u,'create')}
 if(op==='packets'){
 check(u.role==='Supervisor')
 const state=u.desk.view(u.role)
 check(state.phase==='Settled'&&state.opted)
 return send(state.jobs.filter(j=>j.rev===state.revision&&j.status==='Queued').map(prepare))
 }
 if(op==='export')return send(u.desk.export(u.role))
 if(op==='act')await u.desk.act(u.role,x)
 else check(op==='read')
 send(u.desk.view(u.role))
 }catch(e){res.statusCode=400;send({error:['Sign in again','Stale revision or role denied','Invalid access code'].includes(e.message)?e.message:'Request refused. Refresh or check authorization.'})}
 })
 return new Promise((resolve,reject)=>{
 server.once('error',reject)
 server.listen(0,'127.0.0.1',()=>{
 origin='http://localhost:'+server.address().port
 resolve({origin,codes,server,close(){server.close();server.closeAllConnections();for(const d of desks.values())d.close()}})
 })
 })
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const {origin,codes}=await start(fileURLToPath(new URL('./local/',import.meta.url)))
 console.log('\nURITHI  /  Synthetic lab only\n'+origin+'\n\nPrivate session codes, renewed on restart')
 for(const [code,u] of codes)console.log(u.tenant.padEnd(10),u.role.padEnd(13),code)
 console.log('\nKeep this window open. Ctrl+C stops the app.')
 if(process.argv.includes('--open')&&process.platform==='win32')spawn('explorer.exe',[origin],{windowsHide:true}).on('error',()=>console.log(origin))
}
