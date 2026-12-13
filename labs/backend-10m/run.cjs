const fs=require('fs'),cp=require('child_process'),assert=require('assert/strict')
process.chdir(__dirname)
const names='vault claims family audit payouts rules identity storage documents daraja'.split(' ')
const call=(file,...args)=>cp.execFileSync(process.execPath,[file,...args],{stdio:'inherit'})
if(process.argv.includes('--run')){
 call('batch.cjs',...names)
 call('labs/family/run.cjs')
 call('labs/security/run.mjs')
}
const rows=names.map(n=>JSON.parse(fs.readFileSync(n+'.json')))
for(const [i,r] of rows.entries()){
 assert.equal(r.name,names[i]);assert.equal(r.n,1000000)
 assert.equal(Object.values(r.counts).reduce((x,y)=>x+y),r.n)
}
console.table(rows.map(r=>({section:r.name,passed:r.n,seconds:r.seconds})))
if(process.argv.includes('--run'))call('recovery.cjs')
