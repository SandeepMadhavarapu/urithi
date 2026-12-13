process.chdir(__dirname)
const fs=require('fs'),{spawn}=require('child_process')
const hash=()=>require('crypto').createHash('sha256').update(fs.readFileSync('backend.cjs')).update(fs.readFileSync('stress.cjs')).digest('hex')
const before=hash()
fs.mkdirSync('results',{recursive:true})
const start=Date.now()
Promise.all([0,5,10,15].map(i=>new Promise((res,rej)=>spawn(process.execPath,['stress.cjs','1000000',i,5],{stdio:'inherit'}).on('exit',code=>code?rej(Error('suite failed')):res())))).then(()=>{
const suites=fs.readdirSync('results').filter(x=>x.endsWith('.json')).map(x=>JSON.parse(fs.readFileSync('results/'+x)))
if(before!==hash()||new Set(suites.map(s=>s.suite)).size!==20||suites.length!==20||suites.some(x=>x.passed!==1000000))throw Error('incomplete')
const summary={node:process.version,elapsedMs:Date.now()-start,bundleAndRunnerSHA256:before,passed:20000000,suites}
fs.writeFileSync('summary.json',JSON.stringify(summary,null,2))
console.log('PASS 20,000,000 simulated histories')
})
