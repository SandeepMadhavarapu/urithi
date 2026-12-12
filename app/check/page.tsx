"use client";

import { useState } from "react";
import { CheckCircle2, Download, FileWarning, MapPinOff, ShieldCheck, Smartphone } from "lucide-react";
import {
  ImageMetadataReport,
  inspectImageMetadata,
  stripImageMetadata,
  validateUploadedBytes,
} from "@/lib/security/validation";

interface Result {
  name: string;
  sizeKb: number;
  ok: boolean;
  error?: string;
  mime?: string;
  metadata?: ImageMetadataReport;
  cleanUrl?: string;
  cleanName?: string;
}

export default function DocumentCheckPage() {
  const [result, setResult] = useState<Result | null>(null);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (result?.cleanUrl) URL.revokeObjectURL(result.cleanUrl);

    // Everything below runs in this browser. The file is never uploaded.
    const bytes = new Uint8Array(await file.arrayBuffer());
    const validation = validateUploadedBytes(bytes);
    const base: Result = { name: file.name, sizeKb: Math.round(file.size / 1024), ok: validation.valid };
    if (!validation.valid || !validation.detectedMime) {
      setResult({ ...base, error: validation.error });
      return;
    }
    const mime = validation.detectedMime;
    if (mime === "application/pdf") {
      setResult({ ...base, mime });
      return;
    }
    const metadata = inspectImageMetadata(bytes, mime);
    const needsCleaning = metadata.hasExif || metadata.hasGps || metadata.hasTextChunks;
    let cleanUrl: string | undefined;
    if (needsCleaning) {
      const clean = stripImageMetadata(bytes, mime);
      cleanUrl = URL.createObjectURL(new Blob([new Uint8Array(clean)], { type: mime }));
    }
    const ext = mime === "image/png" ? "png" : "jpg";
    setResult({ ...base, mime, metadata, cleanUrl, cleanName: `clean-scan.${ext}` });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="eyebrow">Before you send a photo of a document</p>
        <h1 className="mt-2 font-serif text-3xl text-urithi-950">Check a document scan</h1>
        <p className="mt-2 text-sm leading-relaxed text-urithi-600">
          Phone photos can secretly carry the exact GPS location of your home. Pick a photo or PDF of a document — Urithi checks
          it is a safe, readable format and removes hidden location data.
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
        <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
        <p>
          <span className="font-semibold">This file never leaves your phone.</span> The check runs inside your browser; there is no
          upload and no server.
        </p>
      </div>

      <label className="card flex cursor-pointer flex-col items-center gap-2 border-2 border-dashed border-sand-300 p-10 text-center transition hover:border-urithi-400">
        <ShieldCheck className="h-8 w-8 text-urithi-400" aria-hidden="true" />
        <span className="font-semibold text-urithi-950">Choose a photo or PDF</span>
        <span className="text-xs text-urithi-500">JPEG, PNG or PDF · up to 10 MB</span>
        <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={onFile} className="sr-only" />
      </label>

      {result && (
        <section className="card space-y-4 p-6" aria-live="polite">
          <p className="text-sm text-urithi-500">
            {result.name} · {result.sizeKb} KB
          </p>

          {!result.ok ? (
            <div className="flex gap-3 text-red-900">
              <FileWarning className="h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
              <div>
                <p className="font-semibold">This file can&apos;t be used</p>
                <p className="mt-1 text-sm">{result.error}</p>
                <p className="mt-2 text-sm text-urithi-600">Take a clear photo of the paper document instead.</p>
              </div>
            </div>
          ) : (
            <ul className="space-y-3 text-sm">
              <li className="flex gap-2.5">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>
                  Real {result.mime === "application/pdf" ? "PDF" : result.mime === "image/png" ? "PNG image" : "JPEG photo"} — the file
                  content matches its type.
                </span>
              </li>
              {result.mime === "application/pdf" && (
                <li className="flex gap-2.5">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>No scripts, auto-actions or hidden attachments found inside the PDF.</span>
                </li>
              )}
              {result.metadata && (
                <li className="flex gap-2.5">
                  {result.cleanUrl ? (
                    <MapPinOff className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                  )}
                  <span>
                    {result.metadata.hasGps
                      ? "This photo contained GPS location data. A clean copy without it is ready below."
                      : result.cleanUrl
                        ? "This photo contained camera details. A clean copy without them is ready below."
                        : "No hidden location or camera data found."}
                  </span>
                </li>
              )}
            </ul>
          )}

          {result.cleanUrl && (
            <a href={result.cleanUrl} download={result.cleanName} className="btn-primary">
              <Download className="h-4 w-4" aria-hidden="true" /> Save clean copy
            </a>
          )}

          <p className="border-t border-sand-200 pt-3 text-xs leading-relaxed text-urithi-600">
            Tip: you may cover the cause of death on the certificate before photographing it — a claim checklist doesn&apos;t need
            health information. Always carry the original paper documents to the office.
          </p>
        </section>
      )}
    </div>
  );
}
