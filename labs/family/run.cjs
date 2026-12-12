const {execFileSync}=require('node:child_process');
for(const f of ['test.cjs','ledger-test.cjs','orders.cjs','screen-test.cjs'])execFileSync(process.execPath,[f],{cwd:__dirname,stdio:'inherit'});
