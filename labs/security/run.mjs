import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';
let results='';
for(const name of ['test','integration','model','mutation','advanced','custody','histories']){
  const output=execFileSync(process.execPath,[fileURLToPath(new URL('./'+name+'.mjs',import.meta.url))],{encoding:'utf8'});
  process.stdout.write(output);
  results+=output;
}
if(process.argv.includes('--save')) writeFileSync(new URL('./RESULTS.txt',import.meta.url),results);
