// Offline scenario reducer. No authentication, money movement or legal inference.
const Family=(()=>{
const total=1845000;
const roles=['Spouse','Adult child','Minor child','Guardian','Other kin'];
const minor=p=>p.role==='Minor child';
const member=(id,name,role,house,cents,guardian='')=>({id,name,role,house,cents,guardian});
function start(scenario='grace'){
 const people=[member('g','Grace','Adult child','A',450000),
 member('w','Wanjiru','Spouse','A',600000),
 member('d','Daniel','Adult child','A',345000),
 member('n','Peter','Minor child','A',450000,'w')];
 if(scenario==='houses'){
  people[1].cents=300000;
  people.push(member('s','Salma','Spouse','B',180000),member('k','Kito','Minor child','B',120000,'s'));
 }
 if(scenario==='guardian'){people[3].guardian='';people.push(member('a','Aunt Asha','Guardian','A',0))}
 if(scenario==='adults'){people[3].role='Adult child';people[3].guardian=''}
 if(scenario==='unreachable')people.push(member('j','John','Other kin','B',0));
 const s={scenario,people,total,rev:1,mode:'split',nominee:'',votes:{},checks:{},events:[],tickets:[],reviewers:[],next:1,final:null};
 if(scenario==='unreachable')ticket(s,'j','Contact unavailable');
 if(scenario==='missing')ticket(s,'','Unlisted relative');
 if(scenario==='dispute') ticket(s,'d','Objection');
 if(scenario==='houses')ticket(s,'','Multiple households');
 if(scenario==='guardian')ticket(s,'n','Guardian evidence');
 return s;
}
function ticket(s,id,reason){
 s.tickets.push({id:'R'+String(s.tickets.length+1).padStart(2,'0'),person:id,reason,opened:s.rev,owner:'',closed:0,known:s.people.map(p=>p.id),finding:null});
 if(!s.final){s.reviewers=[];s.votes={};s.checks={}}
}
const money=n=>Number.isSafeInteger(n)&&n>=0&&n<=total;
const adult=p=>!minor(p);
const active=s=>s.tickets.filter(t=>!t.closed);
function issues(s){
 const p=s.people,errors=[];
 if(s.total!==total||!Array.isArray(p)||!p.length||p.length>50)return ['Invalid estate or roster'];
 if(new Set(p.map(x=>x.id)).size!==p.length||p.some(x=>!(/^[a-z][0-9]*$/.test(x.id))||!roles.includes(x.role)||!['A','B','C','D'].includes(x.house)||!money(x.cents)))errors.push('Check the family list and amounts');
 if(p.reduce((a,x)=>a+x.cents,0)!==s.total)errors.push('Shares must equal the estate to the cent');
 if(p.some(x=>minor(x)&&(!x.cents||!p.some(g=>g.id===x.guardian&&adult(g)&&g.id!==x.id))))errors.push('Each listed child needs a protected share and an adult representative');
 if(p.some(x=>x.role==='Guardian'&&x.cents!==0))errors.push('A guardian role alone carries no share');
 if(!['split','nominate'].includes(s.mode)||s.mode==='nominate'&&!p.some(x=>x.id===s.nominee&&adult(x)&&x.cents>0))errors.push('Choose an eligible adult payee');
 if(!p.some(x=>adult(x)))errors.push('Adult representation is missing');
 return errors;
}
function required(s){
 const a=['roster','authority','sim','notice'];
 for(const child of s.people.filter(minor)){
  a.push('trust/'+child.id);
  if(s.people.some(p=>p.id===child.guardian&&p.cents>0))a.push('conflict/'+child.id);
 }
 for(const person of s.people.filter(adult))a.push('notice/'+person.id);
 if(s.mode==='nominate')a.push('mandate');
 return a;
}
function result(s){
 const errors=issues(s),pending=s.people.filter(p=>adult(p)&&s.votes[p.id]!==s.rev);
 const checks=required(s).filter(x=>s.checks[x]!==s.rev);
 const held=s.people.filter(minor).map(x=>({beneficiary:x.id,cents:x.cents,state:'PROTECTED',recipient:null}));
 const due=s.people.filter(x=>adult(x)&&x.cents>0);
 const routes=s.mode==='split'?due.map(x=>({to:x.id,cents:x.cents,for:[x.id]})):
 due.length?[{to:s.nominee,cents:due.reduce((a,x)=>a+x.cents,0),for:due.map(x=>x.id)}]:[];
 const stage=s.final?(s.final.paused?'ESCALATED':'SEALED'):active(s).length?'REVIEW':errors.length?'REVISE':checks.length?'EVIDENCE':pending.length?'CONSENT':s.reviewers.length<2?'STAFF':s.final?'SEALED':'READY';
 return {stage,errors,pending,checks,held,proposed:routes,simulated:stage==='SEALED'?s.final.legs.filter(x=>x.state==='PLANNED'):[]};
}
function step(state,a){
 const s=structuredClone(state),p=s.people.find(x=>x.id===a.id);
 const must=(ok,msg='Action unavailable')=>{if(!ok)throw Error(msg)};
 must(a.rev===s.rev,'Stale revision');
 if(s.final)return afterSeal(s,a,must);
 const reset=()=>{s.rev++;s.votes={};s.checks={};s.reviewers=[];for(const issue of active(s))issue.finding=null};
 const staff=['Maya','Owen','Zuri'];
 const t=s.tickets.find(x=>x.id===a.ticket&&!x.closed);
 const status=result(s);
 switch(a.type){
 case 'edit':
  must(p&&money(a.cents)&&roles.includes(a.role)&&['A','B','C','D'].includes(a.house));
  must(typeof a.guardian==='string'&&(!a.guardian||s.people.some(x=>x.id===a.guardian&&adult(x)&&x!==p)));
  must(!minor(p)||(a.role==='Minor child'&&a.cents>=p.cents),'A protected child cannot be reclassified or lose value in this lab.');
  const changed=p.role!==a.role||p.house!==a.house||p.guardian!==a.guardian||(minor(p)&&p.cents!==a.cents);
  Object.assign(p,{role:a.role,house:a.house,cents:a.cents,guardian:a.role==='Minor child'?a.guardian:''});
  reset();if(changed)ticket(s,p.id,'Family details changed');
  if(s.nominee===p.id&&(minor(p)||!p.cents)){s.nominee='';s.mode='split'}break;
 case 'add':
  must(s.people.length<50&&roles.includes(a.role)&&['A','B','C','D'].includes(a.house)&&money(a.cents));
  const n=s.next++;
  s.people.push(member('p'+n,'Relative '+n,a.role,a.house,a.cents));reset();ticket(s,'p'+n,'New relative');break;
 case 'mode':
  must(a.mode==='split'||a.mode==='nominate'&&s.people.some(x=>adult(x)&&x.cents>0&&x.id===a.id));
  s.mode=a.mode;s.nominee=a.mode==='split'?'':a.id;reset();break;
 case 'withdraw':case 'unreachable':case 'object':case 'missing':
  must(a.type==='missing'||p);
  if(a.type==='withdraw')must(s.votes[p.id]===s.rev);
  reset();ticket(s,p?.id||'',({missing:'Unlisted relative',withdraw:'Consent withdrawn',unreachable:'Contact unavailable',object:'Objection'})[a.type]);break;
 case 'assign':must(t&&!t.owner&&staff.includes(a.staff));t.owner=a.staff;break;
 case 'finding':{
  must(t&&t.owner&&a.staff===t.owner&&a.confirm===true&&!issues(s).length&&!t.finding);
  const allowed=choices(t);
  must(allowed.includes(a.outcome),'Choose a documented outcome');
  if(a.outcome==='Relative added'){
   must(p&&!t.known.includes(p.id)&&!s.tickets.some(v=>v.link===p.id),'Link a newly listed relative');
  }
  t.finding={outcome:a.outcome,revision:s.rev,link:a.outcome==='Relative added'?p.id:''};break;
 }
 case 'resolve':{
  must(t&&t.finding&&t.finding.revision===s.rev&&staff.includes(a.staff)&&a.staff!==t.owner&&a.confirm===true&&!issues(s).length);
  const f=t.finding;t.closed=s.rev+1;t.counter=a.staff;t.link=f.link;reset();break;
 }
 case 'check':
  must(status.stage==='EVIDENCE'&&status.checks.includes(a.key));s.checks[a.key]=s.rev;break;
 case 'consent':
  must(status.stage==='CONSENT'&&p&&adult(p)&&s.votes[a.id]!==s.rev);
  s.votes[a.id]=s.rev;break;
 case 'approve':
  must(status.stage==='STAFF'&&['Irene','Kamau'].includes(a.staff)&&!s.reviewers.includes(a.staff));
  s.reviewers.push(a.staff);break;
 case 'seal':
  must(status.stage==='READY');
  must([...status.proposed,...status.held].reduce((a,x)=>a+x.cents,0)===total);
  s.final={revision:s.rev,kind:'DEMO_ONLY',routes:status.proposed,protected:status.held,
   legs:status.proposed.map((x,i)=>({...x,key:'V'+s.rev+'-L'+(i+1),state:'PLANNED',receipt:null})),paused:false};break;
 default:throw Error('Unsupported action');
 }
 s.events.push({seq:s.events.length+1,rev:s.rev,type:a.type,actor:a.staff||a.id||a.key||'lab'});
 return s;
}
function choices(t){
 if(t.reason==='Unlisted relative')return ['Relative added','Independent search found no additional person'];
 if(t.reason==='Contact unavailable')return ['Contact restored and independently verified'];
 if(t.reason==='Objection'||t.reason==='Consent withdrawn')return ['External determination recorded','Agreement documented after mediation'];
 return ['Revised family record independently checked'];
}
function afterSeal(s,a,must){
 const f=s.final,l=f.legs.find(v=>v.key===a.key);
 const pause=reason=>{f.paused=true;ticket(s,a.id||'',reason)};
 switch(a.type){
 case 'assign':{
  const t=active(s).find(t=>t.id===a.ticket);
  must(t&&!t.owner&&['Maya','Owen','Zuri'].includes(a.staff));t.owner=a.staff;break;
 }
 case 'object':case 'missing':case 'withdraw':
  must(a.type==='missing'||s.people.some(p=>p.id===a.id&&(a.type!=='withdraw'||s.votes[p.id]===s.rev)));
  pause('Post-record referral');break;
 case 'send':must(l&&!f.paused&&l.state==='PLANNED');l.state='UNKNOWN';break;
 case 'confirm':case 'fail':
  must(l&&typeof a.reference==='string'&&/^[A-Z0-9-]{2,48}$/.test(a.reference)&&l.cents===a.cents&&l.to===a.id);
  if(l.state==='SETTLED'||l.state==='FAILED'){
   if(l.receipt===a.reference&&l.state===(a.type==='confirm'?'SETTLED':'FAILED'))return s;
   pause('Conflicting confirmation');break;
  }
  must(l.state==='UNKNOWN');
  if(f.legs.some(x=>x.receipt===a.reference)){pause('Receipt already allocated');break;}
  l.receipt=a.reference;
  l.state=a.type==='confirm'?'SETTLED':'FAILED';
  if(a.type==='fail')pause('Provider failure');break;
 default:must(false,'Recorded plan is immutable');
 }
 s.events.push({seq:s.events.length+1,rev:s.rev,type:a.type,actor:a.staff||a.id||a.key||'lab'});
 return s;
}
function balances(s){
 if(!s.final)return null;
 const b={PLANNED:0,UNKNOWN:0,SETTLED:0,FAILED:0,PROTECTED:s.final.protected.reduce((a,p)=>a+p.cents,0)};
 for(const l of s.final.legs)b[l.state]+=l.cents;
 if(Object.values(b).reduce((a,v)=>a+v,0)!==s.total)throw Error('Unbalanced plan');
 return b;
}
return {choices,balances,roles,minor,start,step,result,issues,active,required};
})();
if(typeof module!=='undefined')module.exports=Family;
