import { PDFDocument, PDFFont, StandardFonts, degrees, rgb } from "pdf-lib";
import { z } from "zod";

/**
 * Draft paperwork, generated entirely in the browser with pdf-lib.
 * Nothing typed here is sent to any server.
 */

export const DraftTemplateSchema = z.enum([
  "cover_letter",
  "affidavit",
  "authority_request",
]);
export type DraftTemplate = z.infer<typeof DraftTemplateSchema>;

export const AuthoritySchema = z.enum(["chief", "dcc", "public_trustee"]);
export type Authority = z.infer<typeof AuthoritySchema>;

export const DraftPdfParamsSchema = z
  .object({
    template: DraftTemplateSchema,
    claimant_name: z.string().trim().min(2).max(120),
    relationship: z.string().trim().min(2).max(80),
    account_nickname: z.string().trim().min(1).max(80),
    county: z.string().trim().min(2).max(80),
    tier_label: z.string().trim().max(80).optional(),
    date_of_death_ym: z.string().regex(/^\d{4}-\d{2}$/).optional(),
    authority: AuthoritySchema.optional(),
  })
  .strict();

export type DraftPdfParams = z.infer<typeof DraftPdfParamsSchema>;

const AUTHORITY_ADDRESS: Record<Authority, { to: string; ask: string }> = {
  chief: {
    to: "The Chief / Assistant Chief",
    ask: "an introduction letter confirming that I am a member of the deceased's family and the rightful next of kin, for submission to Safaricom with my next-of-kin claim",
  },
  dcc: {
    to: "The Deputy County Commissioner",
    ask: "a letter confirming the rightful claimant of the deceased's M-PESA funds, for submission to Safaricom with my next-of-kin claim",
  },
  public_trustee: {
    to: "The Office of the Public Trustee",
    ask: "a letter authorising the release of the deceased's M-PESA funds to the rightful beneficiary, for submission to Safaricom with my next-of-kin claim",
  },
};

/** Standard PDF fonts only cover Latin-1-ish text; fold accents and drop the rest safely. */
export function toPdfSafeText(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E -ÿ–—•]/g, "?");
}

function wrapToWidth(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generateDraftPdf(raw: DraftPdfParams): Promise<Uint8Array> {
  const p = DraftPdfParamsSchema.parse(raw);
  const safe = (s: string | undefined, fallback: string) => toPdfSafeText(s ?? fallback);
  const name = safe(p.claimant_name, "Claimant");
  const relationship = safe(p.relationship, "[relationship]");
  const nickname = safe(p.account_nickname, "Family account");
  const county = safe(p.county, "[county]");
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const month = p.date_of_death_ym
    ? `${MONTHS[Number(p.date_of_death_ym.slice(5, 7)) - 1]} ${p.date_of_death_ym.slice(0, 4)}`
    : "[month and year]";

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Urithi draft - ${p.template}`);
  pdfDoc.setProducer("Urithi (independent prototype)");
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  const margin = 56;
  const textWidth = width - margin * 2;
  let y = height - margin;

  const ink = rgb(0.08, 0.12, 0.2);
  const muted = rgb(0.42, 0.46, 0.52);

  const line = (text: string, opts: { bold?: boolean; size?: number; color?: ReturnType<typeof rgb> } = {}) => {
    const size = opts.size ?? 11;
    page.drawText(text, { x: margin, y, size, font: opts.bold ? bold : regular, color: opts.color ?? ink });
    y -= size + 6;
  };
  const para = (text: string, size = 11) => {
    for (const l of wrapToWidth(text, regular, size, textWidth)) line(l, { size });
    y -= 6;
  };
  const gap = (n: number) => {
    y -= n;
  };

  // Diagonal watermark — these are drafts, never final documents.
  page.drawText(
    p.template === "affidavit" ? "DRAFT - MUST BE SWORN BEFORE A COMMISSIONER FOR OATHS" : "DRAFT - CHECK, COMPLETE AND SIGN BY HAND",
    { x: 70, y: height * 0.3, size: 17, font: bold, color: rgb(0.75, 0.15, 0.15), opacity: 0.16, rotate: degrees(35) }
  );

  const today = new Date().toISOString().slice(0, 10);

  if (p.template === "cover_letter") {
    line("NEXT-OF-KIN CLAIM - COVER LETTER (DRAFT)", { bold: true, size: 14 });
    line("Prepared with Urithi - independent prototype, not legal advice", { size: 9, color: muted });
    gap(12);
    line(`Date: ${today}`);
    line(`From: ${name}, ${county} County`);
    line("To: The Manager, Safaricom Retail Centre");
    gap(10);
    line(`RE: NEXT-OF-KIN CLAIM FOR A DECEASED M-PESA CUSTOMER (${nickname})`, { bold: true, size: 10.5 });
    gap(6);
    para(
      `Dear Sir/Madam, I write to report the passing of the M-PESA account holder [FULL NAME OF DECEASED, write by hand], who passed away in ${month}, and to submit a next-of-kin claim as their ${relationship.toLowerCase()}.`
    );
    para(
      `Balance tier as I understand it: ${safe(p.tier_label, "to be confirmed at the retail centre")}. I enclose the completed Safaricom next-of-kin claims form, the original death certificate, my original identification document, and the supporting document required for this tier.`
    );
    para(
      "I understand that any approved payout is made only to my registered M-PESA account. I confirm that I have not accessed the deceased's account using their PIN or SIM card."
    );
    para("Kindly advise me if any further document is required.");
    gap(14);
    line("Yours faithfully,");
    gap(30);
    line("______________________________");
    line(name);
    line("My registered M-PESA number (write by hand): ____________________");
    line("My ID / passport number (write by hand): ____________________");
  } else if (p.template === "affidavit") {
    line("REPUBLIC OF KENYA", { bold: true, size: 12 });
    line("IN THE MATTER OF THE OATHS AND STATUTORY DECLARATIONS ACT (CAP. 15)", { bold: true, size: 10 });
    gap(4);
    line("AFFIDAVIT IDENTIFYING A NEXT-OF-KIN CLAIMANT (DRAFT)", { bold: true, size: 13 });
    line("For M-PESA balances up to KSh 30,000 - use together with a Chief's letter", { size: 9, color: muted });
    gap(10);
    para(
      `I, ${name}, an adult of sound mind residing in ${county} County in the Republic of Kenya, holder of National ID / Passport No. [write by hand before the Commissioner], do hereby make oath and state as follows:`
    );
    para(
      `1. THAT I am the ${relationship.toLowerCase()} of the late [FULL NAME OF DECEASED], who passed away in ${month}, and I am competent to swear this affidavit.`
    );
    para("2. THAT the deceased held an M-PESA account registered to mobile number [write by hand].");
    para(
      "3. THAT I am the rightful next of kin to claim the funds held in that account, and I request that they be paid to my registered M-PESA account."
    );
    para(
      "4. THAT I have not withdrawn or attempted to withdraw any funds using the deceased's PIN or SIM card."
    );
    para(
      "5. THAT what is stated above is true to the best of my knowledge, information and belief. I understand that a false statement on oath is perjury."
    );
    gap(10);
    line(`SWORN at ____________________ in ${county} County`);
    line("this ______ day of ____________________ 20____");
    gap(24);
    line("DEPONENT: ______________________________");
    gap(22);
    line("BEFORE ME: ______________________________", { bold: true });
    line("COMMISSIONER FOR OATHS (signature and stamp)", { size: 9, color: muted });
  } else {
    const auth = AUTHORITY_ADDRESS[p.authority ?? "chief"];
    line("REQUEST FOR A LETTER - NEXT-OF-KIN CLAIM (DRAFT)", { bold: true, size: 14 });
    line("Prepared with Urithi - independent prototype, not legal advice", { size: 9, color: muted });
    gap(12);
    line(`Date: ${today}`);
    line(`From: ${name}, ${county} County`);
    line(`To: ${auth.to}`);
    gap(10);
    line("RE: REQUEST FOR A LETTER TO SUPPORT AN M-PESA NEXT-OF-KIN CLAIM", { bold: true, size: 10.5 });
    gap(6);
    para(
      `I am the ${relationship.toLowerCase()} of the late [FULL NAME OF DECEASED], who passed away in ${month} and lived in [location / sub-location]. The deceased left funds in an M-PESA account, and Safaricom requires a supporting letter before it can release them to the family.`
    );
    para(`I respectfully request ${auth.ask}.`);
    para(
      "I attach a copy of the death certificate and a copy of my identification document. I am available to provide any further information, including other family members who can confirm my relationship to the deceased."
    );
    gap(14);
    line("Yours faithfully,");
    gap(30);
    line("______________________________");
    line(name);
    line("Phone (write by hand): ____________________");
  }

  page.drawText(
    "Urithi is an independent student prototype, not affiliated with Safaricom PLC or UFAA. General information, not legal advice.",
    { x: margin, y: 30, size: 7.5, font: regular, color: muted }
  );

  return pdfDoc.save();
}
