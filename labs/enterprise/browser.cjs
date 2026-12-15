const {chromium}=require(require.resolve('playwright',{paths:[process.cwd(),require('os').homedir()+'/urithi']})),fs=require('fs'),assert=require('node:assert/strict')
;(async()=>{
const {start}=await import('./server.mjs')
const app=await start(fs.mkdtempSync(require('path').join(require('os').tmpdir(),'urithi-check-')))
let b
try{
b=await chromium.launch({channel:'chrome',headless:true})
const page=await b.newPage({viewport:{width:1280,height:890}})
page.setDefaultTimeout(3500)
page.on('pageerror',e=>console.log(e.message))
const c=await page.context().newCDPSession(page)
await c.send('WebAuthn.enable')
await c.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}})
await page.goto(app.origin)
const click=a=>page.getByRole('button',{name:a,exact:true}).click()
async function login(role,t='Acacia'){
 const code=[...app.codes].find(([,u])=>u.tenant===t&&u.role===role)[0]
 await page.fill('#code',code);await click('Continue')
 await page.waitForSelector('#app h1')
}
async function leave(){await click('Switch account');await page.waitForSelector('#code')}
await login('Member');await click('Enroll passkey')
await page.waitForSelector('#code');await login('Member')
await page.getByText('Required',{exact:true}).waitFor()
await click('Allow updates');await page.getByText('Opted in').waitFor()
await click('Submit family plan');await page.waitForSelector('text=Withdraw consent')
for(const name of ['Wanjiru','Daniel']){await leave();await login(name);await click('Consent');await page.waitForSelector('text=Withdraw consent')}
await leave();await login('Reviewer');await click('Verify evidence');await click('Recommend');await page.waitForSelector('text=Recommended');await leave()
await login('Supervisor');await click('Countersign');await click('Simulate payout');await page.waitForSelector('text=Settled')
await click('Preview dispatch');await page.waitForSelector('dialog pre');await click('Close');await page.screenshot({path:'deskV2.png',fullPage:true})
for(const width of [360,390,768,1280]){await page.setViewportSize({width,height:840});assert(await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))}
await leave();await login('Auditor')
const wait=page.waitForEvent('download');await click('Export signed record');await (await wait).saveAs('demo-export.json')
await leave();await login('Member','Cedar');await page.getByText('Draft',{exact:true}).waitFor()
console.log('PASS Chrome with virtual authenticator, full journey, 4 widths, export, tenant switching')
}finally{if(b)await b.close();app.close()}
})()