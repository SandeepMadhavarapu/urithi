// Prepare synthetic updates. Never include family details.
import { check, digest } from './core.mjs';
import { createHmac } from 'node:crypto';
export function prepare(job) {
  check(job.status === 'Queued' && ['sms', 'email', 'print'].includes(job.channel));
  const message = 'You have a new update. Please sign in through your institution directly.';
  const body =
    job.channel === 'print'
      ? 'PRIVATE CORRESPONDENCE\n\n' + message + '\n\nMember services'
      : message;
  return {
    id: job.id,
    channel: job.channel,
    body,
    subject: 'Member services update',
    synthetic: true,
  };
}
// Partner gateway protocol. No real recipient resolution in this lab.
export async function deliver(job, endpoint, key, http = fetch) {
  const url = new URL(endpoint);
  check(
    url.protocol === 'http:' &&
      url.hostname === '127.0.0.1' &&
      !url.username &&
      !url.password &&
      key?.length >= 32,
  );
  const packet = prepare(job),
    body = JSON.stringify(packet),
    stamp = String(Date.now());
  const signature = createHmac('sha256', key)
    .update(stamp + '.' + body)
    .digest('hex');
  const res = await http(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': job.id,
      'X-Time': stamp,
      'X-Signature': signature,
    },
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  check(res.ok, 'Reconcile delivery before retry');
  const receipt = await res.json();
  check(
    receipt.id === packet.id && receipt.digest === digest(packet) && receipt.accepted === true,
    'Unknown outcome',
  );
  return receipt;
}
