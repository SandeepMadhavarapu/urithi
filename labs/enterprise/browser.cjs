// Test isolated roles in Chrome. Never reuse real browser profiles.
const { chromium } = require(
    require.resolve('playwright', {
      paths: [process.cwd(), require('os').homedir() + '/urithi'],
    }),
  ),
  fs = require('fs'),
  assert = require('node:assert/strict');
(async () => {
  const { start } = await import('./server.mjs');
  const directory = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'urithi-check-'));
  const app = await start(directory);
  let browser;
  try {
    browser = await chromium.launch({
      channel: 'chrome',
      headless: true,
    });
    const page = await browser.newPage({
      viewport: {
        width: 1280,
        height: 890,
      },
    });
    page.setDefaultTimeout(3500);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const protocol = await page.context().newCDPSession(page);
    await protocol.send('WebAuthn.enable');
    await protocol.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    const blocked = [];
    await page.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === app.origin) return route.continue();
      blocked.push(route.request().url());
      return route.abort();
    });
    async function capture(role) {
      for (const width of [360, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 880 });
        await page.evaluate(() => document.fonts.ready);
        assert(
          await page.evaluate(() =>
            [...document.fonts].every((font) => font.status === 'loaded'),
          ),
        );
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if ([360, 1280].includes(width)) {
          await page.screenshot({ path: role + '-' + width + '.png', fullPage: true });
        }
      }
    }
    await page.goto(app.origin);
    const click = (label) =>
      page
        .getByRole('button', {
          name: label,
          exact: true,
        })
        .click();
    async function login(role, tenant = 'Acacia') {
      const code = [...app.codes].find(
        ([, account]) => account.tenant === tenant && account.role === role,
      )[0];
      await page.fill('#code', code);
      await click('Continue');
      await page.waitForSelector('#app h1');
    }
    async function leave() {
      await click('Switch account');
      await page.waitForSelector('#code');
    }
    await login('Member');
    await click('Enroll passkey');
    await page.waitForSelector('#code');
    await login('Member');
    await page
      .getByText('Required', {
        exact: true,
      })
      .waitFor();
    await click('Allow updates');
    await page.getByText('Opted in').waitFor();
    await page.selectOption('#mode', 'split');
    await page.getByText('Three payments').waitFor();
    await page.getByText('Protected · No transfer').waitFor();
    await page.selectOption('#mode', 'grace');
    await capture('Member');
    await click('Submit family plan');
    await page.waitForSelector('text=Withdraw consent');
    for (const name of ['Wanjiru', 'Daniel']) {
      await leave();
      await login(name);
      await click('Consent to plan');
      await page.waitForSelector('text=Withdraw consent');
    }
    await leave();
    await login('Reviewer');
    await click('Verify evidence');
    await click('Recommend payout');
    await page.waitForSelector('text=Recommended');
    await leave();
    await login('Supervisor');
    await capture('Supervisor');
    await click('Countersign payout');
    await click('Simulate payout');
    await page.waitForSelector('text=Settled');
    await click('Preview messages');
    await page.waitForSelector('dialog pre');
    await click('Close');
    await page.screenshot({
      path: 'Settlement.png',
      fullPage: true,
    });
    for (const width of [360, 390, 768, 1280]) {
      await page.setViewportSize({
        width,
        height: 840,
      });
      assert(await page.evaluate('document.documentElement.scrollWidth<=innerWidth'));
    }
    await leave();
    await login('Auditor');
    const wait = page.waitForEvent('download');
    await click('Export signed record');
    await (await wait).saveAs('demo-export.json');
    await leave();
    await login('Member', 'Cedar');
    await page
      .getByText('Draft', {
        exact: true,
      })
      .waitFor();
    assert.deepEqual(blocked, []);
    assert.deepEqual(errors, []);
    console.log(
      'PASS Chrome with virtual authenticator, full journey, 4 widths, export, tenant switching',
    );
  } finally {
    if (browser) await browser.close();
    app.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
})();
