/**
 * Reconciliation against M-PESA's own statement.
 *
 * Status checks prove each payout one by one. This adds the bank-style daily check: take the statement
 * exported from the M-PESA organisation portal and match it, line by line, against the ledger. Every
 * shilling must appear on both sides:
 *  - a confirmed payout with no completed statement line is "missing from statement";
 *  - a completed payout line with a receipt we don't know is "unknown in statement" (money left the
 *    account without a record here: the most serious finding);
 *  - a receipt on both sides with different amounts is an "amount mismatch";
 *  - a receipt we confirmed that the statement shows as not completed is "not completed in statement".
 * Charge lines (same receipt, "Charge" in the details) are fees, totalled separately, never matched.
 *
 * Statement columns, as printed on M-PESA statements: Receipt No., Completion Time, Details,
 * Transaction Status, Paid In, Withdrawn, Balance. Columns are found by name, so order can vary.
 * Amounts are parsed as text into integer cents: no floating point anywhere.
 *
 * No imports, so scripts/reconcile-statement.mjs can load this file directly with Node's type stripping.
 */

export type StatementLine = {
  receipt: string;
  completedAt: string;
  details: string;
  status: string;
  paidInCents: number;
  withdrawnCents: number;
  isCharge: boolean;
};

export type LedgerPayout = { key: string; receipt: string; amountCents: number };

export type Reconciliation = {
  matched: number;
  missingFromStatement: { key: string; receipt: string; amountCents: number }[];
  unknownInStatement: { receipt: string; amountCents: number; details: string }[];
  amountMismatch: { key: string; receipt: string; ledgerCents: number; statementCents: number }[];
  notCompletedInStatement: { key: string; receipt: string; status: string }[];
  feesCents: number;
  clean: boolean;
};

const REQUIRED = {
  receipt: ["receipt no", "receipt no.", "receipt number", "receipt"],
  completedAt: ["completion time", "completion date", "completed"],
  details: ["details", "description"],
  status: ["transaction status", "status"],
  paidIn: ["paid in", "credit"],
  withdrawn: ["withdrawn", "paid out", "debit", "withdrawal"],
} as const;

/** Splits one CSV line, honouring double quotes and doubled quotes inside them. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/** "1,234.50", "-640.00", "", "KES 50" → integer cents (absolute value). Refuses anything else. */
export function toCents(raw: string): number {
  const s = raw.replace(/(ksh|kes|,|\s)/gi, "");
  if (s === "" || s === "-") return 0;
  const m = /^-?(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error(`Not an amount: "${raw}"`);
  const cents = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw new Error(`Amount too large: "${raw}"`);
  return cents;
}

export function parseStatementCsv(text: string): StatementLine[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const headerAt = lines.findIndex((l) => /receipt/i.test(l) && /(withdrawn|paid out|debit)/i.test(l));
  if (headerAt < 0) throw new Error("No statement header found (need a Receipt No. column and a Withdrawn column)");
  const header = splitCsvLine(lines[headerAt]!).map((h) => h.toLowerCase());
  const col = {} as Record<keyof typeof REQUIRED, number>;
  for (const [name, aliases] of Object.entries(REQUIRED) as [keyof typeof REQUIRED, readonly string[]][]) {
    const i = header.findIndex((h) => aliases.includes(h));
    if (i < 0) throw new Error(`Statement is missing the "${aliases[0]}" column`);
    col[name] = i;
  }
  const out: StatementLine[] = [];
  for (const line of lines.slice(headerAt + 1)) {
    if (!line.trim()) continue;
    const c = splitCsvLine(line);
    const receipt = (c[col.receipt] ?? "").toUpperCase();
    if (!/^[A-Z0-9]{8,12}$/.test(receipt)) continue; // page footers, repeated headers, summary rows
    const details = c[col.details] ?? "";
    out.push({
      receipt,
      completedAt: c[col.completedAt] ?? "",
      details,
      status: c[col.status] ?? "",
      paidInCents: toCents(c[col.paidIn] ?? ""),
      withdrawnCents: toCents(c[col.withdrawn] ?? ""),
      isCharge: /charge/i.test(details),
    });
  }
  return out;
}

export function reconcileStatement(ledger: LedgerPayout[], statement: StatementLine[]): Reconciliation {
  const feesCents = statement.filter((l) => l.isCharge).reduce((a, l) => a + l.withdrawnCents, 0);
  const payouts = new Map<string, StatementLine>();
  for (const l of statement) {
    if (l.isCharge || l.withdrawnCents === 0) continue;
    const prev = payouts.get(l.receipt);
    // A receipt that appears twice as a payout is itself a finding: keep the completed one, sum amounts.
    payouts.set(l.receipt, prev ? { ...l, withdrawnCents: prev.withdrawnCents + l.withdrawnCents, status: /completed/i.test(prev.status) ? prev.status : l.status } : l);
  }
  const r: Reconciliation = { matched: 0, missingFromStatement: [], unknownInStatement: [], amountMismatch: [], notCompletedInStatement: [], feesCents, clean: false };
  const known = new Set<string>();
  for (const p of ledger) {
    const receipt = p.receipt.toUpperCase();
    known.add(receipt);
    const line = payouts.get(receipt);
    if (!line) r.missingFromStatement.push({ key: p.key, receipt, amountCents: p.amountCents });
    else if (!/completed/i.test(line.status)) r.notCompletedInStatement.push({ key: p.key, receipt, status: line.status });
    else if (line.withdrawnCents !== p.amountCents) r.amountMismatch.push({ key: p.key, receipt, ledgerCents: p.amountCents, statementCents: line.withdrawnCents });
    else r.matched++;
  }
  for (const [receipt, line] of payouts) {
    if (!known.has(receipt) && /completed/i.test(line.status)) r.unknownInStatement.push({ receipt, amountCents: line.withdrawnCents, details: line.details });
  }
  r.clean = !r.missingFromStatement.length && !r.unknownInStatement.length && !r.amountMismatch.length && !r.notCompletedInStatement.length;
  return r;
}
