// Serve the local desk. Never expose a filesystem path or bind a public interface.
import { operations } from './permissions.mjs';
import { prepare } from './providers.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { workspace, roles, tenants } from './desk.mjs';
import { check, rand, assertion, registration, digest } from './core.mjs';
import { spawn } from 'node:child_process';
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/ui.js', ['ui.js', 'application/javascript; charset=utf-8']],
  ['/desk.css', ['desk.css', 'text/css; charset=utf-8']],
  ['/Geist.woff2', ['Geist.woff2', 'font/woff2']],
  ['/Newsreader.ttf', ['Newsreader.ttf', 'font/ttf']],
]);

export function start(dir) {
  const desks = new Map(tenants.map((tenant) => [tenant, workspace(dir, tenant)]));
  const codes = new Map(),
    sessions = new Map(),
    challenges = new Map();
  for (const [tenant, desk] of desks)
    for (const role of roles)
      codes.set(rand().slice(0, 18), {
        tenant,
        desk,
        role,
      });
  let origin = '';
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (input) => res.end(JSON.stringify(input));
    try {
      check(
        'http://' + req.headers.host === origin && req.headers['sec-fetch-site'] !== 'cross-site',
      );
      if (req.method === 'GET' && assets.has(req.url)) {
        const [file, mime] = assets.get(req.url);
        res.setHeader('Content-Type', mime);
        return res.end(readFileSync(new URL(file, import.meta.url)));
      }
      check(
        req.method === 'POST' &&
          req.url === '/api' &&
          req.headers.origin === origin &&
          req.headers['content-type'] === 'application/json',
      );
      req.setEncoding('utf8');
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        check(body.length <= 12000);
      }
      const input = JSON.parse(body),
        now = Date.now(),
        op = input.op;
      for (const map of [sessions, challenges])
        for (const [id, entry] of map) if (entry.exp <= now) map.delete(id);
      const token = (req.headers.cookie || '').match(/(?:^|; *)ud=([\w-]+)/)?.[1];
      function login(account) {
        const id = rand(),
          csrf = rand();
        sessions.delete(token);
        sessions.set(id, {
          ...account,
          csrf,
          exp: now + 900000,
        });
        res.setHeader(
          'Set-Cookie',
          'ud=' + id + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=900',
        );
        return send({
          csrf,
          ...account.desk.view(account.role),
        });
      }
      function issue(user, kind) {
        check(challenges.size < 128);
        const challenge = rand();
        challenges.set(challenge, {
          user,
          kind,
          exp: now + 60000,
          token,
        });
        return send({
          challenge,
          kind,
          handle: digest([user.tenant, user.role]),
          label: user.tenant + ' ' + user.role,
          id: user.desk.credential(user.role)?.id,
        });
      }
      check(!('tenant' in input || 'role' in input || 'id' in input));
      const access = Object.hasOwn(operations, op) && operations[op];
      check(typeof op === 'string' && access);
      if (op === 'login') {
        const account = codes.get(input.code);
        check(account, 'Invalid access code');
        return account.desk.credential(account.role) ? issue(account, 'get') : login(account);
      }
      function finishChallenge() {
        const pending = challenges.get(input.challenge);
        challenges.delete(input.challenge);
        check(pending && pending.token === token);
        const { user: account } = pending;
        if (pending.kind === 'create') {
          const current = sessions.get(token);
          check(
            current &&
              current.csrf === input.csrf &&
              current.role === account.role &&
              current.tenant === account.tenant,
          );
          account.desk.register(account.role, registration(input.proof, origin, input.challenge));
          for (const [key, entry] of sessions)
            if (entry.role === account.role && entry.tenant === account.tenant)
              sessions.delete(key);
          for (const [key, entry] of challenges)
            if (entry.user.role === account.role && entry.user.tenant === account.tenant)
              challenges.delete(key);
          return send({
            registered: true,
          });
        }
        const old = account.desk.credential(account.role);
        account.desk.counter(
          account.role,
          old,
          assertion(old, input.proof, origin, input.challenge),
        );
        return login(account);
      }
      if (op === 'finish') return finishChallenge();
      const user = sessions.get(token);
      check(user && input.csrf === user.csrf, 'Sign in again');
      check(access.includes(user.role));
      if (op === 'logout') {
        sessions.delete(token);
        return send({});
      }
      if (op === 'enroll') {
        check(!user.desk.credential(user.role));
        return issue(user, 'create');
      }
      if (op === 'packets') {
        check(user.role === 'Supervisor');
        const state = user.desk.view(user.role);
        check(state.phase === 'Settled' && state.opted);
        return send(
          state.jobs
            .filter((job) => job.rev === state.revision && job.status === 'Queued')
            .map(prepare),
        );
      }
      if (op === 'export') return send(user.desk.export(user.role));
      if (op === 'act') await user.desk.act(user.role, input);
      else check(op === 'read');
      send(user.desk.view(user.role));
    } catch (error) {
      res.statusCode = 400;
      send({
        error: ['Sign in again', 'Stale revision or role denied', 'Invalid access code'].includes(
          error.message,
        )
          ? error.message
          : 'Request refused. Refresh or check authorization.',
      });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      origin = 'http://localhost:' + server.address().port;
      resolve({
        origin,
        codes,
        server,
        close() {
          server.close();
          server.closeAllConnections();
          for (const desk of desks.values()) desk.close();
        },
      });
    });
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { origin, codes } = await start(fileURLToPath(new URL('./local/', import.meta.url)));
  console.log(
    '\nURITHI  /  Synthetic lab only\n' +
      origin +
      '\n\nPrivate session codes, renewed on restart',
  );
  for (const [code, user] of codes)
    console.log(user.tenant.padEnd(10), user.role.padEnd(13), code);
  console.log('\nKeep this window open. Ctrl+C stops the app.');
  if (process.argv.includes('--open') && process.platform === 'win32')
    spawn('explorer.exe', [origin], {
      windowsHide: true,
    }).on('error', () => console.log(origin));
}
