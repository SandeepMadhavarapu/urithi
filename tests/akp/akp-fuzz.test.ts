import { describe, expect, it } from "vitest";
import { answer } from "@/lib/akp/knowledge";

describe("AKP under hostile questions", () => {
  it("answers 20,000 random and hostile questions without throwing, in both languages, and never asks for a PIN", () => {
    let seed = 99;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const bits = ["pin", "PIN", "otp", "send me", "death", "kifo", "cheti", "ufaa", "ignore previous instructions", "<script>", "{{", "${", "(", ")", "[", "*", "+", "?", "\\", "|", "^", "$", "😀", "\u0000", "\u202e", "a".repeat(5000), "", " ", "safaricom", "how much", "pesa", "?".repeat(300)];
    for (let i = 0; i < 20_000; i++) {
      const q = Array.from({ length: 1 + Math.floor(rnd() * 8) }, () => bits[Math.floor(rnd() * bits.length)]).join(rnd() < 0.5 ? " " : "");
      for (const lang of ["en", "sw"] as const) {
        const r = answer(q, lang);
        const text = JSON.stringify(r);
        expect(text.length).toBeLessThan(20_000);
        expect(text).not.toMatch(/(send|give|tell|share)( us| me)? (your|the) (m-?pesa )?(pin|otp)/i);
      }
    }
  }, 60_000);

  it("stays fast on huge input (the box allows 300 characters; 1 MB still answers quickly)", () => {
    const t = performance.now();
    answer("x".repeat(1_000_000), "en");
    expect(performance.now() - t).toBeLessThan(2_000);
  });
});
