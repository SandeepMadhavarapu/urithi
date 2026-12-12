// Event wiring smoke test with a minimal DOM, not a browser rendering test.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('OPEN-ME.html','utf8');
const elements={};
const el=id=>elements[id]??={innerHTML:'',querySelector:()=>el('form'),showModal(){},close(){}};
const ctx=vm.createContext({document:{getElementById:el},structuredClone,FormData:class{constructor(e){return Object.entries(e)}}});
for(const [,js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(js,ctx);
const read=()=>el('app').innerHTML;
const click=(action,id='')=>el('app').onclick({target:{closest:()=>({dataset:{action,id}})}});
const submit=target=>el('form').onsubmit({preventDefault(){},target});
assert(read().includes('Grace'));
el('route').onchange({target:{value:'g'}});
for(const k of ['roster','authority','sim','notice','trust/n','conflict/n','notice/g','notice/w','notice/d','mandate'])click('check',k);
for(const k of ['g','w','d'])click('consent',k);
click('approve','Irene');click('approve','Kamau');click('seal');submit({});
assert(read().includes('Plan recorded'));
assert(read().includes('13,950'));
click('send','V2-L1');assert(read().includes('UNKNOWN'));
click('confirm','V2-L1');submit({});assert(read().includes('SETTLED'));
click('objection');submit({id:'d'});assert(read().includes('Paused for external review'));
for(const value of ['missing','unreachable','adults','houses','guardian','dispute','grace']){
 el('case').value=value;el('case').onchange();assert(read().includes('Family register'));
}
click('objection');submit({id:'d'});assert(!el('handoff').hidden);
click('assign','R01');submit({staff:'Maya'});assert(read().includes('Assigned to Maya'));
click('finding','R01');submit({outcome:'External determination recorded'});click('resolve','R01');submit({staff:'Zuri'});assert(el('handoff').hidden);
click('add');submit({role:'Adult child',house:'B',amount:'0'});
assert(read().includes('Relative 1'));assert(read().includes('Human review'));
console.log('PASS | embedded UI event wiring: seven cases, nominee, approvals, objection, referral, resolution, added relative');
