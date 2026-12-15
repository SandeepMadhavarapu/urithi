const el=id=>document.getElementById(id)
let csrf,view
async function api(op,params={}){
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,csrf,...params})})
 const data=await r.json();if(data.error)throw Error(data.error)
 return data
}
const bin=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0))
const enc=x=>btoa(String.fromCharCode(...new Uint8Array(x))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
async function pass(options){
 const create=options.kind==='create'
 const common={challenge:bin(options.challenge),timeout:55000}
 const c=create?await navigator.credentials.create({publicKey:{...common,rp:{id:'localhost',name:'Urithi local demo'},user:{id:bin(options.handle),name:options.label,displayName:options.label},pubKeyCredParams:[{type:'public-key',alg:-7}],authenticatorSelection:{userVerification:'required'},attestation:'none'}}):
 await navigator.credentials.get({publicKey:{...common,rpId:'localhost',allowCredentials:[{id:bin(options.id),type:'public-key'}],userVerification:'required'}})
 const r=c.response
 return api('finish',{challenge:options.challenge,proof:{id:c.id,client:enc(r.clientDataJSON),auth:enc(create?r.getAuthenticatorData():r.authenticatorData),...(create?{pub:enc(r.getPublicKey())}:{sig:enc(r.signature)})}})
}
const line=(key,value)=>'<div class=line><span>'+key+'</span><b>'+value+'</b></div>'
const money=x=>'KSh '+x.toLocaleString('en-US')
const btn=(a)=>'<button data-action="'+a+'">'+a+'</button>'
function render(s){
 view=s;el('login').hidden=true
 const hint={Draft:'Grace chooses how to route the adult shares. Peter’s share remains protected.', 'Family review':'Waiting for '+['Wanjiru','Daniel'].filter(n=>!s.signed.includes(n)).join(' and ')+'. Each signs in with their own code.',Signed:'Reviewer checks the issuer signature and file digest.',Checked:'Reviewer recommends the signed plan.',Recommended:'Supervisor countersigns after reviewing the split.',Authorized:'Supervisor can replay the synthetic payout.',Held:'Supervisor must reopen. New consent is required.',Settled:'Adult payout reconciled. Peter’s amount stays locked. Auditor can export the evidence.'}
 el('app').innerHTML='<div class=row><div><small>'+s.tenant+' / '+s.role+' / '+s.id+'</small><h1>Family settlement</h1></div><div class=actions>'+btn('Switch account')+btn('Refresh')+'</div></div>'+
 '<div class=grid><section class=hero><div class=row><small>Josephat Kamau Mwangi</small><span class=tag>'+s.phase+'</span></div><h1>KSh 18,450</h1><div class=split><div style="width:75.61%"></div></div><div class=row><span>Adult shares · KSh 13,950</span><span>Protected · KSh 4,500</span></div><p>Plan '+s.revision+' · Record '+s.version+'</p></section>'+
 '<section><h2>Next action</h2><p>'+hint[s.phase]+'</p>'+(s.actions.includes('Submit family plan')?'<label>Adult payment plan<select id=mode><option value=grace>Nominate Grace · KSh 13,950</option><option value=split>Split between three adults</option></select></label>':'')+'<div class=actions>'+s.actions.map(btn).join('')+(s.role==='Auditor'?btn('Export signed record'):'')+(s.role==='Supervisor'&&s.phase==='Settled'&&s.opted?btn('Preview dispatch'):'')+'</div></section></div>'+
 '<section><div class=row><h2>Family plan</h2><small id=route></small></div><div id=roster></div></section>'+
 '<div class=grid><section><h2>Control checks</h2>'+line('Lab issuer & digest',s.checked?'Verified':'Pending')+line('Signed by',s.signed.map(x=>x==='Member'?'Grace':x).join(', ')||'Awaiting consent')+line('Updates',s.opted?'Opted in':'Off')+line('Delivery queue',s.jobs.filter(x=>x.status==='Queued').length+' local only')+line('Passkey',s.passkey?'Required':'Optional')+(!s.passkey?btn('Enroll passkey'):'')+
 (s.ledger?'<h2>Simulated reconciliation</h2>'+s.ledger.map(t=>line(s.allocation.roster.find(p=>p.id===t.to).name+' / '+t.receipt,money(t.amount)+' / '+t.entries.reduce((a,b)=>a+b,0)+' net cents')).join(''):'')+'</section><section><h2>Signed history</h2>'+s.trail.map(e=>line(e.action,e.role)).join('')+'<details><summary>Chain digest</summary><code>'+s.head+'</code></details></section></div><footer>Offline training Â· Server-held signing keys Â· No external delivery or actual payment</footer>'
 const roster=()=>{
 const mode=el('mode')?.value||s.mode
 el('route').textContent=mode==='grace'?'Nominee · Grace':'Individual payments'
 el('roster').innerHTML=s.allocation.roster.map(p=>line(p.name+' · '+p.role, money(p.cents/100)+' · '+(p.id==='n'?'Protected / no transfer':(mode==='grace'?'via Grace':'Direct')+' / '+(s.signed.includes(p.id==='g'?'Member':p.name)?'Signed':'Pending')))).join('')
 }
 if(el('mode')){el('mode').value=s.mode;el('mode').onchange=roster}
 roster()
}
async function run(fn){
 el('error').textContent=''
 try{await fn()}catch(e){el('error').textContent=e.message;window.scrollTo(0,0)}
}
document.querySelector('form').onsubmit=e=>{e.preventDefault();run(async()=>{
 let d=await api('login',{code:el('code').value.trim()});el('code').value=''
 if(d.kind)d=await pass(d)
 csrf=d.csrf;render(d)
})}
document.onclick=e=>{const a=e.target.dataset.action;if(!a)return
 run(async()=>{
 if(a==='Switch account'){await api('logout');location.reload();return}
 if(a==='Refresh')return render(await api('read'))
 if(a==='Enroll passkey'){await pass(await api('enroll'));location.reload();return}
 if(a==='Preview dispatch'){
 const packets=await api('packets')
 const dialog=document.createElement('dialog')
 const body=document.createElement('pre')
 body.textContent=packets.map(p=>p.channel.toUpperCase()+'  /  PREVIEW ONLY\n'+p.body).join('\n\n')||'No queued items'
 const close=document.createElement('button');close.textContent='Close';close.onclick=()=>dialog.close()
 const print=document.createElement('button');print.textContent='Print preview';print.onclick=()=>window.print()
 dialog.append(body,close,print);document.body.append(dialog);dialog.showModal();return}
 if(a==='Export signed record'){
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(await api('export'),null,2)],{type:'application/json'}));link.download='training.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);return}
 render(await api('act',{action:a,version:view.version,request:crypto.randomUUID(),mode:a==='Submit family plan'?el('mode').value:null}))
 })
}
