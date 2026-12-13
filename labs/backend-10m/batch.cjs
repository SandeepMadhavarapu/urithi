const {spawn}=require('node:child_process')
const names=process.argv.slice(2)
async function worker(){while(names.length){
const n=names.shift()
await new Promise((resolve,reject)=>spawn(process.execPath,['cases.cjs',n,'1000000'],{stdio:'inherit'}).on('exit',code=>code?reject(Error(n)):resolve()))
}}
Promise.all(Array.from({length:4},worker))
