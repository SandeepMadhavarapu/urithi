import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  inspectImageMetadata,
  stripImageMetadata,
  validateUploadedBytes,
} from "@/lib/security/validation";
import { envelopeDecrypt, envelopeEncrypt } from "@/lib/security/crypto";
import { DraftPdfParamsSchema, generateDraftPdf, toPdfSafeText } from "@/lib/pdf/templates";

describe("upload validation & abuse case #3 (malicious PDF)", () => {
  it("accepts a clean PDF by magic bytes", () => {
    const pdf = new TextEncoder().encode("%PDF-1.7\n1 0 obj <<>> endobj\n%%EOF");
    const res = validateUploadedBytes(pdf, "application/pdf");
    expect(res.valid).toBe(true);
    expect(res.detectedMime).toBe("application/pdf");
  });

  it("rejects a PDF containing embedded JavaScript", () => {
    const evilPdf = new TextEncoder().encode(
      "%PDF-1.7\n1 0 obj << /JavaScript (app.alert(1)) >> endobj"
    );
    const res = validateUploadedBytes(evilPdf, "application/pdf");
    expect(res.valid).toBe(false);
    expect(res.error).toContain("/JavaScript");
  });

  it("rejects a disguised executable with .pdf declared MIME", () => {
    const fakePdf = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]); // MZ header
    const res = validateUploadedBytes(fakePdf, "application/pdf");
    expect(res.valid).toBe(false);
    expect(res.error).toContain("Unsupported file signature");
  });

  it("rejects files over 10 MB", () => {
    const huge = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    huge.set([0x25, 0x50, 0x44, 0x46, 0x2d], 0);
    const res = validateUploadedBytes(huge, "application/pdf");
    expect(res.valid).toBe(false);
    expect(res.error).toContain("10 MB");
  });

  it("strips EXIF APP1 segment from JPEG images", () => {
    // Minimal JPEG: SOI + APP1 (EXIF GPS) + SOS + EOI
    const jpegWithExif = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      0xff, 0xda, 0x00, 0x02, 0x11, 0x22,
      0xff, 0xd9,
    ]);
    const stripped = stripImageMetadata(jpegWithExif, "image/jpeg");
    expect(stripped.length).toBeLessThan(jpegWithExif.length);
    // APP1 marker (0xFF 0xE1) must be gone
    expect(stripped[2]).toBe(0xff);
    expect(stripped[3]).toBe(0xda);
  });
});

describe("AES-256-GCM envelope encryption & integrity", () => {
  it("encrypts and decrypts round-trip and detects tampering", () => {
    const masterKey = crypto.randomBytes(32);
    const plaintext = new TextEncoder().encode("Sensitive death certificate scan");
    const encrypted = envelopeEncrypt(plaintext, masterKey);
    const decrypted = envelopeDecrypt(encrypted, masterKey);
    expect(decrypted.toString("utf-8")).toBe("Sensitive death certificate scan");

    // Tamper with ciphertext
    const tampered = {
      ...encrypted,
      ciphertextBase64: Buffer.from("tampered-bytes").toString("base64"),
    };
    expect(() => envelopeDecrypt(tampered, masterKey)).toThrow();
    // A shortened tag or IV is refused outright (GCM truncation attack).
    const short = (b64: string, n: number) => Buffer.from(b64, "base64").subarray(0, n).toString("base64");
    expect(() => envelopeDecrypt({ ...encrypted, authTagBase64: short(encrypted.authTagBase64, 4) }, masterKey)).toThrow(/Tag must be exactly 16/);
    expect(() => envelopeDecrypt({ ...encrypted, wrappedDekAuthTagBase64: short(encrypted.wrappedDekAuthTagBase64, 4) }, masterKey)).toThrow(/Wrapped key tag/);
    expect(() => envelopeDecrypt({ ...encrypted, ivBase64: short(encrypted.ivBase64, 8) }, masterKey)).toThrow(/IV must be exactly 12/);
    expect(() => envelopeDecrypt({ ...encrypted, wrappedDekIvBase64: short(encrypted.wrappedDekIvBase64, 8) }, masterKey)).toThrow(/Wrapped key IV/);
  });
});

// JPEG with an EXIF APP1 segment containing a GPS IFD pointer (tag 0x8825, little-endian)
const jpegWithGps = new Uint8Array([
  0xff, 0xd8,
  0xff, 0xe1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49, 0x2a, 0x00, 0x25, 0x88, 0x00, 0x00,
  0xff, 0xda, 0x00, 0x02, 0x11, 0x22,
  0xff, 0xd9,
]);

describe("photo location privacy", () => {
  it("detects GPS metadata in a JPEG", () => {
    const report = inspectImageMetadata(jpegWithGps, "image/jpeg");
    expect(report.hasExif).toBe(true);
    expect(report.hasGps).toBe(true);
  });

  it("after stripping, no EXIF or GPS remains", () => {
    const clean = stripImageMetadata(jpegWithGps, "image/jpeg");
    expect(inspectImageMetadata(clean, "image/jpeg")).toEqual({
      hasExif: false,
      hasGps: false,
      hasTextChunks: false,
    });
  });

  it("strips a 9 MB phone photo without crashing", () => {
    const big = new Uint8Array(9 * 1024 * 1024);
    big.set(jpegWithGps.subarray(0, 20), 0);
    big.set([0xff, 0xda, 0x00, 0x02], 20);
    const clean = stripImageMetadata(big, "image/jpeg");
    expect(clean.byteLength).toBe(big.byteLength - 18);
  });

  it("removes PNG text and eXIf chunks but keeps image chunks", () => {
    const chunk = (type: string, data: number[]) => [
      0, 0, 0, data.length, ...type.split("").map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0,
    ];
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ...chunk("IHDR", [1, 2, 3]),
      ...chunk("tEXt", [65, 66]),
      ...chunk("eXIf", [1]),
      ...chunk("IEND", []),
    ]);
    expect(inspectImageMetadata(png, "image/png").hasExif).toBe(true);
    const clean = stripImageMetadata(png, "image/png");
    expect(inspectImageMetadata(clean, "image/png")).toEqual({
      hasExif: false,
      hasGps: false,
      hasTextChunks: false,
    });
  });
});

describe("draft paperwork (generated in the browser)", () => {
  const params = {
    template: "affidavit" as const,
    claimant_name: "Wanjik\u0169 Ng\u2019ang\u2019a \u{1F64F}",
    relationship: "Daughter",
    account_nickname: "Baba's account",
    county: "Murang'a",
    date_of_death_ym: "2025-04",
  };

  it("folds accents and drops characters standard PDF fonts can't draw", () => {
    expect(toPdfSafeText("Wanjik\u0169 Ng\u2019ang\u2019a \u{1F64F}")).toBe("Wanjiku Ng'ang'a ??");
  });

  it.each(["cover_letter", "affidavit", "authority_request"] as const)(
    "generates a valid %s PDF even with non-Latin names",
    async (template) => {
      const bytes = await generateDraftPdf({ ...params, template, authority: "dcc" });
      expect(new TextDecoder("latin1").decode(bytes.subarray(0, 5))).toBe("%PDF-");
    }
  );

  it("rejects extra fields such as ID numbers", () => {
    expect(
      DraftPdfParamsSchema.safeParse({ ...params, national_id: "12345678" }).success
    ).toBe(false);
  });
});
