process.chdir(__dirname)
const fs=require('fs'),assert=require('node:assert/strict'),x=require('./summary.json')
assert.equal(x.bundleAndRunnerSHA256,require('crypto').createHash('sha256').update(fs.readFileSync('backend.cjs')).update(fs.readFileSync('stress.cjs')).digest('hex'))
assert.equal(new Set(x.suites.map(r=>r.suite)).size,20)
assert.equal(x.suites.length,20)
for(const r of x.suites){assert.equal(r.passed,1000000);assert.deepEqual(r,require('./results/'+r.suite+'.json'))}
console.log('PASS | bundle and harness digest, 20 result records and counts agree. Unsigned evidence.')
