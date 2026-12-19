import { describe, expect, it } from "vitest";
import { parseStatementCsv, reconcileStatement, splitCsvLine, toCents } from "@/lib/payouts/statement";

// Synthetic statement in the layout M-PESA statements print (Receipt No., Completion Time, Details,
// Transaction Status, Paid In, Withdrawn, Balance), with a title block, charge lines and a footer.
const CSV = `\uFEFFM-PESA ORGANISATION STATEMENT
Organisation: Urithi sandbox (synthetic)
Receipt No.,Completion Time,Details,Transaction Status,Paid In,Withdrawn,Balance
SBX0000001,2026-12-15 10:00:01,"Business Payment to 2547****412 - A. Claimant",Completed,,"-18,450.00","81,550.00"
SBX0000001,2026-12-15 10:00:01,Business Payment Charge,Completed,,-23.00,"81,527.00"
SBX0000002,2026-12-15 10:05:00,Business Payment to 2547****413,Completed,,-500.00,"81,027.00"
SBX0000003,2026-12-15 10:06:00,Business Payment to 2547****414,Failed,,-700.00,"81,027.00"
SBX0000004,2026-12-15 10:07:00,Business Payment to 2547****415,Completed,,-999.50,"80,027.50"
SBX0000009,2026-12-15 10:09:00,Business Payment to 2547****499,Completed,,-1000.00,"79,027.50"
SBX0000010,2026-12-15 11:00:00,Working account top-up,Completed,"100,000.00",,"179,027.50"
For self-help dial *334#,,,,,,
`;

const LEDGER = [
  { key: "payout-UR-1-a", receipt: "SBX0000001", amountCents: 18_450_00 }, // matches
  { key: "payout-UR-2-a", receipt: "sbx0000002", amountCents: 600_00 }, // amount mismatch (case-insensitive receipt)
  { key: "payout-UR-3-a", receipt: "SBX0000003", amountCents: 700_00 }, // statement says Failed
  { key: "payout-UR-4-a", receipt: "SBX0000004", amountCents: 999_50 }, // matches, with cents
  { key: "payout-UR-5-a", receipt: "SBX0000005", amountCents: 100_00 }, // not on the statement
];

describe("M-PESA statement reconciliation", () => {
  it("parses amounts as exact integer cents, never floats", () => {
    expect(toCents("-18,450.00")).toBe(1_845_000);
    expect(toCents("999.5")).toBe(99_950);
    expect(toCents("KES 50")).toBe(5_000);
    expect(toCents("")).toBe(0);
    expect(toCents("-")).toBe(0);
    expect(() => toCents("12.345")).toThrow(/Not an amount/);
    expect(() => toCents("abc")).toThrow(/Not an amount/);
    expect(() => toCents("99999999999999999999")).toThrow(/too large/);
  });

  it("splits quoted CSV cells, including commas and doubled quotes", () => {
    expect(splitCsvLine('a,"b, c","say ""hi""",')).toEqual(["a", "b, c", 'say "hi"', ""]);
  });

  it("finds the header below a title block and skips footers and summary rows", () => {
    const lines = parseStatementCsv(CSV);
    expect(lines).toHaveLength(7);
    expect(lines[0]).toMatchObject({ receipt: "SBX0000001", withdrawnCents: 1_845_000, isCharge: false, status: "Completed" });
    expect(lines[1]).toMatchObject({ isCharge: true, withdrawnCents: 2_300 });
    expect(lines[6]).toMatchObject({ paidInCents: 10_000_000, withdrawnCents: 0 });
  });

  it("names every kind of discrepancy and totals fees separately", () => {
    const r = reconcileStatement(LEDGER, parseStatementCsv(CSV));
    expect(r.matched).toBe(2);
    expect(r.amountMismatch).toEqual([{ key: "payout-UR-2-a", receipt: "SBX0000002", ledgerCents: 600_00, statementCents: 500_00 }]);
    expect(r.notCompletedInStatement).toEqual([{ key: "payout-UR-3-a", receipt: "SBX0000003", status: "Failed" }]);
    expect(r.missingFromStatement).toEqual([{ key: "payout-UR-5-a", receipt: "SBX0000005", amountCents: 100_00 }]);
    expect(r.unknownInStatement).toEqual([{ receipt: "SBX0000009", amountCents: 1_000_00, details: "Business Payment to 2547****499" }]);
    expect(r.feesCents).toBe(2_300);
    expect(r.clean).toBe(false);
  });

  it("flags a difference of even one shilling", () => {
    const line = parseStatementCsv("Receipt No.,Completion Time,Details,Transaction Status,Paid In,Withdrawn\nSBX0000001,t,Business Payment,Completed,,-18451.00");
    expect(reconcileStatement([LEDGER[0]!], line).amountMismatch).toEqual([
      { key: "payout-UR-1-a", receipt: "SBX0000001", ledgerCents: 1_845_000, statementCents: 1_845_100 },
    ]);
  });

  it("is clean when every shilling matches", () => {
    const lines = parseStatementCsv(CSV).filter((l) => ["SBX0000001", "SBX0000004"].includes(l.receipt));
    const r = reconcileStatement([LEDGER[0]!, LEDGER[3]!], lines);
    expect(r).toMatchObject({ matched: 2, clean: true, feesCents: 2_300 });
  });

  it("treats a receipt paid out twice as one total, so a double payment shows as a mismatch", () => {
    const dup = `Receipt No.,Completion Time,Details,Transaction Status,Paid In,Withdrawn,Balance
SBX0000001,t,Business Payment,Failed,,-100.00,0
SBX0000001,t,Business Payment,Completed,,-18450.00,0
SBX0000001,t,Business Payment,Completed,,-18450.00,0`;
    const r = reconcileStatement([LEDGER[0]!], parseStatementCsv(dup));
    expect(r.amountMismatch[0]).toMatchObject({ ledgerCents: 1_845_000, statementCents: 3_700_000 });
    const failedOnly = `Receipt No.,Completion Time,Details,Transaction Status,Paid In,Withdrawn,Balance
SBX0000077,t,Business Payment,Failed,,-1.00,0
SBX0000077,t,Business Payment,Declined,,-1.00,0`;
    expect(reconcileStatement([], parseStatementCsv(failedOnly)).unknownInStatement).toEqual([]);
  });

  it("refuses a file that is not a statement, or is missing a column", () => {
    expect(() => parseStatementCsv("hello,world")).toThrow(/No statement header/);
    expect(() => parseStatementCsv("Receipt No.,Withdrawn\nSBX0000001,-1.00")).toThrow(/missing the "completion time" column/);
    const shortRow = parseStatementCsv("Receipt No.,Completion Time,Details,Transaction Status,Paid In,Withdrawn\nSBX0000001");
    expect(shortRow[0]).toMatchObject({ completedAt: "", details: "", status: "", paidInCents: 0, withdrawnCents: 0 });
    expect(parseStatementCsv("Receipt No.,Completion Time,Details,Transaction Status,Paid In,Withdrawn\n\n,,,,,")).toEqual([]);
    // Columns are found by name, in any order; a short row with no receipt cell is skipped.
    const reordered = "Completion Time,Receipt No.,Details,Transaction Status,Paid In,Withdrawn\nt\nt,SBX0000001,Business Payment,Completed,,-1.00";
    expect(parseStatementCsv(reordered)).toEqual([expect.objectContaining({ receipt: "SBX0000001", withdrawnCents: 100 })]);
  });
});
