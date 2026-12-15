// Test local notifications. Never resolve real recipients.
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { digest, rand } from './core.mjs';
import { deliver } from './providers.mjs';
import assert from 'node:assert/strict';
const key = rand(),
  seen = new Map();
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const headers = req.headers,
    packet = JSON.parse(body);
  if (
    Math.abs(Date.now() - Number(headers['x-time'])) > 60000 ||
    headers['idempotency-key'] !== packet.id ||
    createHmac('sha256', key)
      .update(headers['x-time'] + '.' + body)
      .digest('hex') !== headers['x-signature']
  ) {
    res.writeHead(403);
    res.end();
    return;
  }
  const old = seen.get(packet.id);
  if (old && old.digest !== digest(packet)) {
    res.writeHead(409);
    res.end();
    return;
  }
  if (!old)
    seen.set(packet.id, {
      id: packet.id,
      digest: digest(packet),
      accepted: true,
    });
  res.end(JSON.stringify(seen.get(packet.id)));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const url = 'http://127.0.0.1:' + server.address().port;
  for (const channel of ['sms', 'email', 'print']) {
    const job = {
      id: rand(),
      channel,
      status: 'Queued',
    };
    await deliver(job, url, key);
    await deliver(job, url, key);
    await assert.rejects(deliver(job, url, rand()));
    await assert.rejects(
      deliver(
        {
          ...job,
          status: 'Cancelled',
        },
        url,
        key,
      ),
    );
  }
  assert.equal(seen.size, 3);
  let invoked = false;
  const probe = () => {
    invoked = true;
  };
  const job = { id: rand(), channel: 'sms', status: 'Queued' };
  await assert.rejects(deliver(job, 'https://example.invalid', key, probe));
  assert.equal(invoked, false);
} finally {
  server.close();
  server.closeAllConnections();
}
console.log('PASS | three loopback channels, retry deduplication, cancelled jobs, wrong key');
