// One-command check that your Daraja SANDBOX app works end to end with Urithi's request shape.
// Sandbox money is not real. Refuses to run against production.
//
//   node --env-file=.env.local scripts/daraja-sandbox-check.mjs
//
// Needs in .env.local (never commit it):
//   DARAJA_ENV=sandbox
//   DARAJA_CONSUMER_KEY=...            DARAJA_CONSUMER_SECRET=...
//   DARAJA_SHORTCODE=600xxx            DARAJA_INITIATOR_NAME=testapi
//   DARAJA_SECURITY_CREDENTIAL=...     (from scripts/daraja-security-credential.mjs)
//   DARAJA_CALLBACK_BASE_URL=https://<your tunnel, e.g. ngrok>   DARAJA_CALLBACK_SECRET=<32+ random chars>
//   SANDBOX_TEST_MSISDN=2547XXXXXXXX   (the test number shown on your Daraja sandbox app)
//
// It (1) gets an OAuth token, (2) sends one KSh 10 B2C request with a fresh key, (3) prints the
// acknowledgement. Daraja then POSTs the final result to your callback URL. That proves your
// credentials, shortcode and URLs work. Because this test payment was not created through
// Urithi's payout store, the callback route acknowledges it and safely ignores it.
import { randomUUID } from "node:crypto";

const env = process.env;
if ((env.DARAJA_ENV ?? "sandbox") !== "sandbox") {
  console.error("Refusing: this script only runs against the sandbox.");
  process.exit(1);
}
for (const k of ["DARAJA_CONSUMER_KEY", "DARAJA_CONSUMER_SECRET", "DARAJA_SHORTCODE", "DARAJA_INITIATOR_NAME", "DARAJA_SECURITY_CREDENTIAL", "DARAJA_CALLBACK_BASE_URL", "DARAJA_CALLBACK_SECRET", "SANDBOX_TEST_MSISDN"]) {
  if (!env[k]) {
    console.error(`Missing ${k}`);
    process.exit(1);
  }
}
const host = "https://sandbox.safaricom.co.ke";
const basic = Buffer.from(`${env.DARAJA_CONSUMER_KEY}:${env.DARAJA_CONSUMER_SECRET}`).toString("base64");
const tokRes = await fetch(`${host}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${basic}` } });
const tok = await tokRes.json().catch(() => ({}));
if (!tok.access_token) {
  console.error(`OAuth failed (${tokRes.status})`, tok);
  process.exit(1);
}
console.log("1/3 OAuth token received");
const key = `sbx-${randomUUID().slice(0, 18)}`;
const cb = (k) => `${env.DARAJA_CALLBACK_BASE_URL.replace(/\/$/, "")}/api/payouts/daraja/${k}/${env.DARAJA_CALLBACK_SECRET}`;
const body = {
  OriginatorConversationID: key,
  InitiatorName: env.DARAJA_INITIATOR_NAME,
  SecurityCredential: env.DARAJA_SECURITY_CREDENTIAL,
  CommandID: "BusinessPayment",
  Amount: 10,
  PartyA: env.DARAJA_SHORTCODE,
  PartyB: env.SANDBOX_TEST_MSISDN,
  Remarks: "Urithi sandbox check",
  QueueTimeOutURL: cb("b2c-timeout"),
  ResultURL: cb("b2c-result"),
  Occasion: "Urithi",
};
const res = await fetch(`${host}/mpesa/b2c/v3/paymentrequest`, { method: "POST", headers: { Authorization: `Bearer ${tok.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const ack = await res.json().catch(() => ({}));
console.log(`2/3 B2C request sent with key ${key}: HTTP ${res.status}`);
console.log("3/3 Acknowledgement:", { ...ack });
console.log(ack.ResponseCode === "0" ? "Accepted. Daraja will POST the result to your callback URL." : "Not accepted: check the fields above.");
