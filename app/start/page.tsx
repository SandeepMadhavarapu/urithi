"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft, ArrowRight, Lock } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { saveCase } from "@/lib/demo-store";
import { KENYA_COUNTIES } from "@/lib/security/validation";
import { BalanceBandSchema, TriStateSchema, YesNoSchema } from "@/lib/rules/types";

const TOTAL_STEPS = 6;
const todayIso = () => new Date().toISOString().slice(0, 10);

const WizardSchema = z
  .object({
    relationship: z.string().min(2),
    account_nickname: z.string().trim().max(60).optional(),
    county: z.enum(KENYA_COUNTIES),
    approx_balance_band: BalanceBandSchema,
    date_of_death: z
      .string()
      .regex(/^\d{4}-\d{2}$/, "Choose the month and year")
      .refine((v) => v <= todayIso().slice(0, 7), "This month is in the future"),
    activity_known: z.enum(["yes", "no"]),
    last_known_activity_date: z.string().optional(),
    has_will: TriStateSchema,
    already_has_grant: YesNoSchema,
    consent_accepted: z.literal(true, { error: "Please tick the box to continue." }),
  })
  .superRefine((v, ctx) => {
    if (v.activity_known === "yes") {
      const d = v.last_known_activity_date ?? "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        ctx.addIssue({ code: "custom", path: ["last_known_activity_date"], message: "Pick a date, or choose “I don't know”." });
      } else if (d > todayIso()) {
        ctx.addIssue({ code: "custom", path: ["last_known_activity_date"], message: "This date is in the future." });
      }
    }
  });

type WizardValues = z.infer<typeof WizardSchema>;

const STEP_FIELDS: Record<number, (keyof WizardValues)[]> = {
  1: ["relationship", "account_nickname"],
  2: ["county"],
  3: ["approx_balance_band"],
  4: ["date_of_death"],
  5: ["activity_known", "last_known_activity_date"],
  6: ["has_will", "already_has_grant", "consent_accepted"],
};

const BALANCE_OPTIONS = [
  { value: "le_30k", label: "Up to KSh 30,000", hint: "A chief's letter and affidavit can be enough." },
  { value: "30k_to_200k", label: "KSh 30,001 – 200,000", hint: "Needs a DCC or Public Trustee letter, or a court grant." },
  { value: "gt_200k", label: "Above KSh 200,000", hint: "Needs a court grant." },
  { value: "unknown", label: "I don't know", hint: "We'll show the strictest list so you're never turned away." },
] as const;

function Choice({
  name,
  value,
  label,
  hint,
  register,
}: {
  name: keyof WizardValues;
  value: string;
  label: string;
  hint?: string;
  register: ReturnType<typeof useForm<WizardValues>>["register"];
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-sand-200 bg-white p-4 transition hover:border-urithi-300 has-[:checked]:border-urithi-900 has-[:checked]:bg-urithi-50">
      <input type="radio" value={value} {...register(name)} className="mt-1 h-4 w-4 accent-urithi-900" />
      <span>
        <span className="block font-medium text-urithi-950">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-urithi-600">{hint}</span>}
      </span>
    </label>
  );
}

export default function StartWizardPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [step, setStep] = useState(1);

  const {
    register,
    handleSubmit,
    watch,
    trigger,
    formState: { errors },
  } = useForm<WizardValues>({
    resolver: zodResolver(WizardSchema),
    mode: "onTouched",
    defaultValues: {
      relationship: "Child",
      account_nickname: "",
      county: "Nairobi",
      approx_balance_band: "unknown",
      date_of_death: "",
      activity_known: "no",
      last_known_activity_date: "",
      has_will: "unknown",
      already_has_grant: "no",
      consent_accepted: false as unknown as true,
    },
  });

  const activityKnown = watch("activity_known");

  const next = async () => {
    const ok = await trigger(STEP_FIELDS[step]);
    if (ok) setStep((s) => Math.min(TOTAL_STEPS, s + 1));
  };

  const onSubmit = (v: WizardValues) => {
    const caseId = `case-${crypto.randomUUID().slice(0, 8)}`;
    saveCase({
      id: caseId,
      account_nickname: v.account_nickname?.trim() || "Family M-PESA account",
      claimant_relationship: v.relationship,
      summary_tag: v.county,
      status: "not_started",
      checked_doc_ids: [],
      created_at: todayIso(),
      input: {
        approx_balance_band: v.approx_balance_band,
        has_will: v.has_will,
        date_of_death: v.date_of_death,
        last_known_activity_date:
          v.activity_known === "yes" ? v.last_known_activity_date : undefined,
        already_has_grant: v.already_has_grant,
        county: v.county,
      },
    });
    router.push(`/plan/${caseId}`);
  };

  const err = (field: keyof WizardValues) =>
    errors[field]?.message ? (
      <p role="alert" className="mt-2 text-sm font-medium text-red-700">
        {String(errors[field]?.message)}
      </p>
    ) : null;

  const inputClass =
    "mt-2 w-full rounded-xl border border-sand-300 bg-white px-4 py-3 text-base text-urithi-950 focus:border-urithi-700";

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="font-serif text-3xl text-urithi-950">{t.wizard.title}</h1>
        <p className="mt-2 text-sm text-urithi-600">{t.wizard.subtitle}</p>
      </div>

      <div className="space-y-2" aria-live="polite">
        <p className="eyebrow">
          {t.wizard.stepOf.replace("{step}", String(step)).replace("{total}", String(TOTAL_STEPS))}
        </p>
        <div className="flex gap-1.5">
          {Array.from({ length: TOTAL_STEPS }, (_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 rounded-full ${i < step ? "bg-urithi-900" : "bg-sand-200"}`}
            />
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="card space-y-6 p-6 sm:p-8" noValidate>
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <label htmlFor="relationship" className="text-lg font-semibold text-urithi-950">
                What was your relationship to the person who passed away?
              </label>
              <select id="relationship" {...register("relationship")} className={inputClass}>
                <option value="Spouse">Husband / Wife</option>
                <option value="Child">Son / Daughter</option>
                <option value="Parent">Mother / Father</option>
                <option value="Sibling">Brother / Sister</option>
                <option value="Grandchild">Grandchild</option>
                <option value="Other relative">Other relative</option>
                <option value="Court-appointed administrator">Court-appointed administrator</option>
              </select>
            </div>
            <div>
              <label htmlFor="account_nickname" className="font-medium text-urithi-950">
                A name for this plan <span className="font-normal text-urithi-500">(optional)</span>
              </label>
              <input
                id="account_nickname"
                type="text"
                maxLength={60}
                placeholder="e.g. Mum's account"
                {...register("account_nickname")}
                className={inputClass}
              />
              <p className="mt-2 text-xs text-urithi-500">
                A nickname is enough. Please don&apos;t type phone numbers, ID numbers or PINs.
              </p>
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <label htmlFor="county" className="text-lg font-semibold text-urithi-950">
              Which county did they live in?
            </label>
            <p className="mt-1 text-sm text-urithi-600">
              This tells you where to get the chief&apos;s or commissioner&apos;s letter.
            </p>
            <select id="county" {...register("county")} className={inputClass}>
              {KENYA_COUNTIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        )}

        {step === 3 && (
          <fieldset className="space-y-3">
            <legend className="text-lg font-semibold text-urithi-950">
              Roughly how much was in their M-PESA account?
            </legend>
            <p className="text-sm text-urithi-600">
              Safaricom asks for different documents depending on the amount. A rough band is enough.
            </p>
            {BALANCE_OPTIONS.map((o) => (
              <Choice key={o.value} name="approx_balance_band" value={o.value} label={o.label} hint={o.hint} register={register} />
            ))}
          </fieldset>
        )}

        {step === 4 && (
          <div>
            <label htmlFor="date_of_death" className="text-lg font-semibold text-urithi-950">
              When did they pass away?
            </label>
            <p className="mt-1 text-sm text-urithi-600">Month and year only. We&apos;re sorry for your loss.</p>
            <input
              id="date_of_death"
              type="month"
              max={todayIso().slice(0, 7)}
              {...register("date_of_death")}
              className={inputClass}
            />
            {err("date_of_death")}
          </div>
        )}

        {step === 5 && (
          <fieldset className="space-y-3">
            <legend className="text-lg font-semibold text-urithi-950">
              Do you know the last time money moved in their M-PESA?
            </legend>
            <p className="text-sm text-urithi-600">
              The 2-year clock before the money goes to UFAA starts from the last transaction, not the date of death.
            </p>
            <Choice name="activity_known" value="yes" label="Yes, I know roughly when" register={register} />
            <Choice
              name="activity_known"
              value="no"
              label="I don't know"
              hint="We'll estimate from the month they passed away."
              register={register}
            />
            {activityKnown === "yes" && (
              <div className="pt-1">
                <label htmlFor="last_known_activity_date" className="font-medium text-urithi-950">
                  Approximate date of the last transaction
                </label>
                <input
                  id="last_known_activity_date"
                  type="date"
                  max={todayIso()}
                  {...register("last_known_activity_date")}
                  className={inputClass}
                />
                {err("last_known_activity_date")}
              </div>
            )}
          </fieldset>
        )}

        {step === 6 && (
          <div className="space-y-6">
            <fieldset className="space-y-3">
              <legend className="text-lg font-semibold text-urithi-950">Did they leave a written will?</legend>
              <Choice name="has_will" value="yes" label="Yes" register={register} />
              <Choice name="has_will" value="no" label="No" register={register} />
              <Choice name="has_will" value="unknown" label="Not sure" register={register} />
            </fieldset>
            <fieldset className="space-y-3">
              <legend className="font-semibold text-urithi-950">
                Does the family already have a court grant (Letters of Administration or Grant of Probate)?
              </legend>
              <Choice name="already_has_grant" value="no" label="No, not yet" register={register} />
              <Choice name="already_has_grant" value="yes" label="Yes, we have it" register={register} />
            </fieldset>

            <div className="rounded-xl border border-sand-200 bg-sand-50 p-4 text-sm text-urithi-700">
              <p className="flex items-center gap-2 font-semibold text-urithi-950">
                <Lock className="h-4 w-4" aria-hidden="true" /> Your privacy
              </p>
              <p className="mt-1.5 leading-relaxed">
                Your answers stay in this browser only — nothing is sent to a server. You can delete them at any
                time from the plan page or the Privacy page.
              </p>
              <label className="mt-3 flex cursor-pointer items-start gap-2.5">
                <input type="checkbox" {...register("consent_accepted")} className="mt-0.5 h-4 w-4 accent-urithi-900" />
                <span className="font-medium text-urithi-950">
                  I understand Urithi is an independent tool, not Safaricom or UFAA, and gives general information,
                  not legal advice.
                </span>
              </label>
              {err("consent_accepted")}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-sand-200 pt-5">
          {step > 1 ? (
            <button type="button" onClick={() => setStep((s) => s - 1)} className="btn-secondary">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t.wizard.back}
            </button>
          ) : (
            <span />
          )}
          {step < TOTAL_STEPS ? (
            <button type="button" onClick={next} className="btn-primary">
              {t.wizard.next}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button type="submit" className="btn-primary">
              {t.wizard.submit}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
