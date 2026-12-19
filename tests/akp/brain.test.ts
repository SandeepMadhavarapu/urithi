import { describe, expect, it } from "vitest";
import { KNOWLEDGE, SUGGESTIONS, answer, readAmount } from "@/lib/akp/knowledge";
import { PLAIN_LANGUAGE } from "@/lib/rules/explanations";

const cases: Array<[string, "en" | "sw", string | null]> = [
  ["Where do I start?", "en", "where-start"],
  ["Nianzie wapi?", "sw", "where-start"],
  ["What documents do I need?", "en", "documents"],
  ["Nahitaji hati gani?", "sw", "documents"],
  ["Is it too late?", "en", "deadline"],
  ["Je, nimechelewa?", "sw", "deadline"],
  ["Can I use their PIN?", "en", "pin"],
  ["Naweza kutumia PIN yake?", "sw", "pin"],
  ["Is my data safe?", "en", "privacy"],
  ["Taarifa zangu ziko salama?", "sw", "privacy"],
  ["he had fuliza debt", "en", "loans"],
  ["how do I check UFAA, dial 361?", "en", "ufaa"],
  ["which office do I go to", "en", "where-go"],
  ["is a chief letter enough", "en", "chief"],
  ["do we need a lawyer for probate", "en", "court"],
  ["are you a real person?", "en", "who-is-akp"],
  ["my siblings are in a dispute", "en", "dispute"],
  ["the names are spelled differently on the ID", "en", "name-mismatch"],
  ["is this free?", "en", "cost"],
  ["what's the weather in Mombasa", "en", null],
];

describe("AKP answers from checked knowledge only", () => {
  it.each(cases)("%s (%s) → %s", (q, lang, id) => {
    expect(answer(q, lang).entryId).toBe(id);
  });

  it("puts safety first whenever a PIN or OTP is mentioned", () => {
    expect(answer("where do I go to share my OTP", "en").entryId).toBe("pin");
    expect(answer("nenosiri", "sw").entryId).toBe("pin");
  });

  it("answers a balance with the exact verified tier", () => {
    expect(answer("about 20,000", "en")).toMatchObject({ entryId: "tier:le_30k", text: PLAIN_LANGUAGE["ke-safaricom-nok-tier-le-30k"]!.en });
    expect(answer("he had KSh 150k", "en").entryId).toBe("tier:30k_to_200k");
    expect(answer("1.5m", "en").entryId).toBe("tier:gt_200k");
    expect(answer("salio ni 30001", "sw")).toMatchObject({ entryId: "tier:30k_to_200k", text: PLAIN_LANGUAGE["ke-safaricom-nok-tier-30k-200k"]!.sw });
  });

  it("does not mistake years, dates or USSD codes for a balance", () => {
    expect(readAmount("it has been 2 years")).toBeNull();
    expect(readAmount("by 1 november")).toBeNull();
    expect(readAmount("dial *361#")).toBeNull();
    expect(readAmount("he died in 2025")).toBeNull();
    expect(readAmount("50k")).toBe(50_000);
  });

  it("is honest when it does not know, and never guesses", () => {
    const r = answer("can I claim his bank account at Equity?", "en");
    expect(r.entryId).toBeNull();
    expect(r.text).toMatch(/won't guess/);
  });

  it("handles greetings, thanks and grief gently", () => {
    expect(answer("habari", "sw").entryId).toBe("greeting");
    expect(answer("asante", "sw").entryId).toBe("thanks");
    expect(answer("my father died", "en").entryId).toBe("grief");
    expect(answer("   ", "en").entryId).toBeNull();
  });

  it("every entry has both languages, and every suggestion has an answer", () => {
    for (const e of KNOWLEDGE) {
      expect(e.answer.en.length).toBeGreaterThan(20);
      expect(e.answer.sw.length).toBeGreaterThan(20);
    }
    for (const lang of ["en", "sw"] as const) for (const s of SUGGESTIONS[lang]) expect(answer(s, lang).entryId).not.toBeNull();
  });

  it("never asks a family for a PIN, OTP or password", () => {
    for (const e of KNOWLEDGE) for (const text of Object.values(e.answer)) expect(text).not.toMatch(/(enter|send|give|share) (me )?your (pin|otp|password)/i);
  });
});
