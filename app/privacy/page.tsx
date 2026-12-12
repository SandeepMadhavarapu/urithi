"use client";

import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { deleteAllLocalData, loadUserCases } from "@/lib/demo-store";

export default function PrivacyPage() {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleExport = () => {
    const payload = JSON.stringify({ exported_at: new Date().toISOString(), plans: loadUserCases() }, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "urithi-my-data.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMsg("Downloaded — that file is everything Urithi holds about you.");
  };

  const handleDeleteAll = () => {
    deleteAllLocalData();
    setStatusMsg("Deleted. Nothing about you remains in Urithi on this device.");
  };

  const sections = [
    {
      title: "What Urithi keeps",
      body: "Only what's needed to show your plan: your relationship to the person who died, the county, a balance band (never the exact amount), the month they passed away, an optional date of last transaction, whether there is a will or court grant, and which documents you've ticked. Your name for the draft letters is never saved.",
    },
    {
      title: "Where it is kept",
      body: "In this browser only (local storage). There are no accounts, no server database, no analytics and no third-party trackers. The site's security policy blocks it from sending your data anywhere.",
    },
    {
      title: "What Urithi never asks for",
      body: "M-PESA PINs, OTPs, passwords, ID numbers, KRA PINs, the deceased's phone number or exact balances. If anyone claiming to be Urithi, Safaricom or UFAA asks for these, it is a scam.",
    },
    {
      title: "Your rights under Kenya's Data Protection Act, 2019",
      body: "You can see everything held about you (export below) and erase it instantly (delete below). A future online version would be registered with the Office of the Data Protection Commissioner before launch, with a completed Data Protection Impact Assessment.",
    },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="eyebrow">Privacy</p>
        <h1 className="mt-2 font-serif text-3xl text-urithi-950">Your family&apos;s information stays with you</h1>
      </div>

      <section className="card divide-y divide-sand-200">
        {sections.map((s) => (
          <div key={s.title} className="p-6">
            <h2 className="font-semibold text-urithi-950">{s.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-urithi-700">{s.body}</p>
          </div>
        ))}
      </section>

      <section className="card space-y-4 p-6">
        <h2 className="font-semibold text-urithi-950">Your data, your control</h2>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={handleExport} className="btn-secondary">
            <Download className="h-4 w-4" aria-hidden="true" /> Export my data
          </button>
          <button
            type="button"
            onClick={handleDeleteAll}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-700 px-5 py-3 text-sm font-semibold text-white hover:bg-red-800"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete everything now
          </button>
        </div>
        {statusMsg && (
          <p role="status" className="text-sm font-medium text-emerald-800">
            {statusMsg}
          </p>
        )}
      </section>
    </div>
  );
}
