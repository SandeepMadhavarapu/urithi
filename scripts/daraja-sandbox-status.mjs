// Ask the Daraja SANDBOX for the status of a payout sent by daraja-sandbox-check.mjs.
// This is the check Urithi relies on before it marks anything paid.
//
//   node --env-file=.env.local scripts/daraja-sandbox-status.mjs <OriginatorConversationID> [TransactionID]
//
// The answer is POSTed to <DARAJA_CALLBACK_BASE_URL>/api/payouts/daraja/status-result/<secret>.
import { randomUUID } from "node:crypto";

const env = process.env;
if ((env.DARAJA_ENV ?? "sandbox") !== "sandbox") {
  console.error("Refusing: this script only runs against the sandbox.");
  process.exit(1);
}
const [originatorId, transactionId] = process.argv.slice(2);
if (!originatorId) {
  console.error("Usage: node --env-file=.env.local scripts/daraja-sandbox-status.mjs <OriginatorConversationID> [TransactionID]");
  process.exit(1);
}
const host = "https://sandbox.safaricom.co.ke";
const basic = Buffer.from(`${env.DARAJA_CONSUMER_KEY}:${env.DARAJA_CONSUMER_SECRET}`).toString("base64");
const tokRes = await fetch(`${host}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${basic}` } });
const tok = await tokRes.json().catch(() => ({}));
if (!tok.access_token) {
  console.error(`OAuth failed (${tokRes.status})`, tok);
  process.exit(1);
}
const cb = (k) => `${env.DARAJA_CALLBACK_BASE_URL.replace(/\/$/, "")}/api/payouts/daraja/${k}/${env.DARAJA_CALLBACK_SECRET}`;
const body = {
  Initiator: env.DARAJA_INITIATOR_NAME,
  SecurityCredential: env.DARAJA_SECURITY_CREDENTIAL,
  CommandID: "TransactionStatusQuery",
  ...(transactionId ? { TransactionID: transactionId } : {}),
  OriginalConversationID: originatorId,
  OriginatorConversationID: `sts-${randomUUID().slice(0, 18)}`,
  PartyA: env.DARAJA_SHORTCODE,
  IdentifierType: "4",
  ResultURL: cb("status-result"),
  QueueTimeOutURL: cb("status-timeout"),
  Remarks: "Urithi status check",
  Occasion: "Urithi",
};
const res = await fetch(`${host}/mpesa/transactionstatus/v1/query`, { method: "POST", headers: { Authorization: `Bearer ${tok.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
const ack = await res.json().catch(() => ({}));
console.log(`Status query sent: HTTP ${res.status}`);
console.log("Acknowledgement:", ack);
console.log(String(ack.ResponseCode) === "0" ? "Accepted. The status result will arrive at your callback URL (look for /status-result/)." : "Not accepted: check the fields above.");
