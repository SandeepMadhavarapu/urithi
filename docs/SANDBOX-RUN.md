# Daraja sandbox run, end to end (15 Dec 2026)

One B2C payout went through Safaricom's Daraja **sandbox** from start to finish: request accepted, result
callback received, and the result independently confirmed by a TransactionStatus query. Sandbox only: no real
money moved, and the recipient is Safaricom's public test customer.

| Step | What Safaricom returned |
|---|---|
| B2C request (shortcode 600992, initiator `testapi`, KSh 10 to 254708374149) | ResponseCode 0, "Accept the service request successfully" |
| B2C result callback | ResultCode 0, "The service request is processed successfully", amount 10, receipt **ULF030GX4F**, credit party "254708374149 - John Doe" |
| TransactionStatus query for ULF030GX4F | ResponseCode 0 |
| Status result callback | ResultCode 0, TransactionStatus **Completed**, Amount 10.0, ReceiptNo **ULF030GX4F** |

Both callback bodies are stored unedited in
[`tests/fixtures/daraja-sandbox-2026-12-15.json`](../tests/fixtures/daraja-sandbox-2026-12-15.json), and
[`tests/integrations/sandbox-replay.test.ts`](../tests/integrations/sandbox-replay.test.ts) replays them through the
payout engine. The result callback alone does not confirm the payout; the status answer does, with the same
receipt and amount. The ledger then holds one balanced pair with no phone number, and repeated callbacks change
nothing.

## How it got unblocked

- Earlier runs on shortcode 600989 returned ResultCode **8006** ("security credential is locked") for the
  shared `testapi` initiator. Safaricom API Support unlocked it on 14 Dec.
- After the unlock, 600989 rejected B2C requests with `500.002.1001`. Safaricom API Support asked for tests on
  sandbox shortcode **600992**.
- On 600992, a credential generated earlier was rejected with ResultCode **2001** ("initiator information is
  invalid"). The security credential supplied by Safaricom API Support for 600992 succeeded.

## Not claimed

This shows the integration's request, callback and status handling against the sandbox. It is not a production
integration with M-PESA. Production needs Safaricom's approval, a production Daraja app and live credentials.
