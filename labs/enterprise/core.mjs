// Check lab evidence and passkeys. Never contact a payment provider.
import * as crypto from 'node:crypto';
import bank from './bank.cjs';
export const check = (ok, msg = 'Request refused') => {
  if (!ok) throw Error(msg);
};
export const rand = () => crypto.randomBytes(32).toString('base64url');
export const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest();
export const digest = (value) => sha(JSON.stringify(value)).toString('hex');
export const parse = (encoded) => Buffer.from(encoded, 'base64url');
export const serial = (value) => Buffer.from(JSON.stringify(value));
export function attest(privateKey, claims, bytes) {
  const payload = {
    ...claims,
    sha256: sha(bytes).toString('hex'),
  };
  return {
    payload,
    sig: crypto.sign(null, serial(payload), privateKey).toString('base64url'),
  };
}
export function inspect(publicKey, envelope, bytes, scope, now = Date.now()) {
  const { payload: payload, sig } = envelope;
  check(crypto.verify(null, serial(payload), publicKey, parse(sig)), 'Issuer signature invalid');
  check(payload.sha256 === sha(bytes).toString('hex'), 'Document changed');
  check(
    payload.scope === scope &&
      payload.type === 'synthetic-record' &&
      payload.issuer === 'lab' &&
      Number.isSafeInteger(payload.issued) &&
      Number.isSafeInteger(payload.expires) &&
      payload.issued <= now &&
      now < payload.expires,
    'Wrong scope or expired',
  );
  return payload.sha256;
}
export function lock(key, id, bytes) {
  const iv = crypto.randomBytes(12),
    cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(id));
  return [iv, Buffer.concat([cipher.update(bytes), cipher.final()]), cipher.getAuthTag()].map(
    (value) => value.toString('base64url'),
  );
}
export function unlock(key, id, packet) {
  const [iv, data, tag] = packet.map(parse),
    decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(id));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}
export function client(proof, origin, challenge, type) {
  const json = JSON.parse(parse(proof.client));
  check(
    json.origin === origin &&
      json.challenge === challenge &&
      json.type === type &&
      !json.crossOrigin,
    'Client mismatch',
  );
  const authData = parse(proof.auth);
  check(
    authData.length >= 37 &&
      authData.subarray(0, 32).equals(sha('localhost')) &&
      (authData[32] & 5) === 5,
    'User verification required',
  );
  return authData;
}
export function assertion(credential, proof, origin, challenge) {
  const authData = client(proof, origin, challenge, 'webauthn.get');
  check(
    credential.id === proof.id &&
      crypto.verify(
        'sha256',
        Buffer.concat([authData, sha(parse(proof.client))]),
        {
          key: parse(credential.pub),
          format: 'der',
          type: 'spki',
        },
        parse(proof.sig),
      ),
    'Invalid signature',
  );
  const counter = authData.readUInt32BE(33);
  check((!credential.counter && !counter) || counter > credential.counter, 'Counter regression');
  return counter;
}
export function registration(proof, origin, challenge) {
  const authData = client(proof, origin, challenge, 'webauthn.create');
  check(
    authData[32] & 64 &&
      authData.length > 55 &&
      authData.readUInt16BE(53) > 0 &&
      authData.subarray(55, 55 + authData.readUInt16BE(53)).equals(parse(proof.id)),
  );
  const pub = crypto
    .createPublicKey({
      key: parse(proof.pub),
      format: 'der',
      type: 'spki',
    })
    .export({
      format: 'jwk',
    });
  check(pub.crv === 'P-256' && pub.kty === 'EC');
  // Standard ES256 COSE representation used by the demo authenticator.
  const cose = Buffer.concat([
    Buffer.from('a5010203262001215820', 'hex'),
    parse(pub.x),
    Buffer.from('225820', 'hex'),
    parse(pub.y),
  ]);
  check(
    authData
      .subarray(55 + authData.readUInt16BE(53), 55 + authData.readUInt16BE(53) + cose.length)
      .equals(cose),
    'Unsupported authenticator format',
  );
  return {
    id: proof.id,
    pub: proof.pub,
    counter: authData.readUInt32BE(33),
  };
}
// A fixed tuple, independent of route order, retries, or the request UUID.
export function payoutKey(scope, recipient) {
  return 'payout-' + sha(serial([scope, recipient])).toString('base64url');
}

async function confirm(store, key, amount, receipt, now) {
  const report = bank.b2cResult(key, 0, {
    TransactionReceipt: receipt,
    TransactionAmount: amount,
  });
  await bank.recordProviderReport(store, bank.parseResultCallback(report), 'result', now);
  check(!store.postings.some((posting) => posting.key === key));

  // A callback alone is not settlement. Replay the status to exercise store.settle again.
  const queryId = 'q-' + key;
  await bank.recordStatusRequested(store, key, queryId, now);
  const result = bank.parseResultCallback(
    bank.b2cResult(queryId, 0, {
      TransactionStatus: 'Completed',
      ReceiptNo: receipt,
      Amount: String(amount),
    }),
  );
  for (let i = 0; i < 2; i++) {
    const payout = await bank.recordStatusResult(store, result, now);
    check(payout.state === 'confirmed' && payout.receipt === receipt);
  }
}

async function simulateLeg(store, scope, leg, onSend) {
  const amount = leg.cents / 100;
  const key = payoutKey(scope, leg.to);
  const receipt = 'R' + key.slice(-12);
  const now = Date.now();
  const instruction = {
    key,
    amountCents: leg.cents,
    msisdn: 'fixture-' + leg.to,
    remarks: 'Synthetic',
  };
  await bank.preparePayout(store, 'UR-1001', instruction, now);
  let sends = 0;
  const send = () =>
    bank.sendPayout(
      store,
      key,
      async () => {
        sends++;
        onSend?.(key);
        return { kind: 'accepted', conversationId: key, originatorConversationId: key };
      },
      now,
    );
  await send();
  await send();
  check(sends === 1);
  await confirm(store, key, amount, receipt, now);
  const pair = store.postings.filter((posting) => posting.key === key);
  check(
    pair.length === 2 && pair[0].deltaCents === -leg.cents && pair[1].deltaCents === leg.cents,
  );
  const accounts = pair.map((posting) => posting.account);
  check(accounts[0] === 'estate:UR-1001' && accounts[1] === 'beneficiary:' + key);
  return {
    to: leg.to,
    key,
    amount,
    receipt,
    accounts,
    entries: pair.map((row) => row.deltaCents),
    sends,
  };
}

export async function simulate(scope, routes, onSend) {
  check(routes.length > 0 && new Set(routes.map((route) => route.to)).size === routes.length);
  for (const route of routes) {
    check(['g', 'w', 'd'].includes(route.to) && !route.for.includes('n'));
    check(Number.isSafeInteger(route.cents) && route.cents > 0 && route.cents % 100 === 0);
  }
  const store = new bank.MemoryPayoutStore();
  const ledger = [];
  for (const leg of routes) ledger.push(await simulateLeg(store, scope, leg, onSend));
  check(store.postings.length === routes.length * 2);
  return ledger;
}
