const fs=require('node:fs');
const read=n=>fs.readFileSync(n,'utf8');
fs.writeFileSync('OPEN-ME.html',read('shell.html').replace('/*ENGINE*/',()=>read('family.js')).replace('/*APP*/',()=>read('app.js')));
