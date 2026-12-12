import type { ReactNode } from "react";
import { Lock } from "lucide-react";

export const ksh = (cents: number) => `KSh ${(cents / 100).toLocaleString("en-KE", { maximumFractionDigits: 0 })}`;
export const mask = (msisdn: string) => `${msisdn.slice(0, 2)}•• ••• ${msisdn.slice(-3)}`;
export const fmtDate = (ms: number) => new Date(ms).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });
export const fmtTime = (ms: number) =>
  new Date(ms).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * A thin gold hairline with a soft glow. It replaces the old kanga border
 * and marks the top of a section without decoration.
 */
export function KangaBand({ className = "" }: { className?: string; flip?: boolean }) {
  return (
    <span aria-hidden="true" className={`block h-px w-full bg-gradient-to-r from-transparent via-ug-turmeric/70 to-transparent ${className}`} />
  );
}

/** The Urithi mark: a U cradling a living flame, in brass. */
export function Orb({ size = 28, pulse = false }: { size?: number; pulse?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 96 96"
      width={size * 0.9}
      height={size * 0.9}
      fill="#B8925A"
      className={`shrink-0 ${pulse ? "animate-pulse" : ""}`}
    >
      <g transform="translate(0 -6)">
        <path d="M15 24h7.5a3 3 0 0 1 3 3v26a22.5 22.5 0 0 0 45 0V27a3 3 0 0 1 3-3H81a3 3 0 0 1 3 3v26a36 36 0 0 1-72 0V27a3 3 0 0 1 3-3Z" />
        <path d="M55 12C44 18 38 27 40 35c1 4-3 8-3 13 0 3.6 1.8 6.5 4.4 9h12.9c3-3.2 4.7-7.1 4.7-11.2 0-8.3-8.9-12.4-9.6-20-.4-4.7 2-9.2 5.6-13.8Z" />
      </g>
    </svg>
  );
}

/** Ambient light: one violet glow and one gold glow behind the content. */
export function Glow({ gold = "50% 28%", violet = "12% 4%" }: { gold?: string; violet?: string }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{
        background: `radial-gradient(420px 320px at ${violet}, rgba(184,146,90,.07), transparent 70%), radial-gradient(360px 300px at ${gold}, rgba(184,146,90,.13), transparent 70%)`,
      }}
    />
  );
}

/** Dark indigo app screen inside a darker device, lit by two soft glows. */
export function PhoneFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="mx-auto w-full max-w-[392px] font-verify">
      <div className="rounded-[46px] bg-ug-deep p-[10px] shadow-[0_30px_80px_rgba(0,0,0,.55),0_0_0_1px_rgba(255,255,255,.06)]">
        <div role="region" aria-label={label} className="relative flex h-[760px] flex-col overflow-hidden rounded-[37px] bg-ug-cotton text-ug-ink">
          <Glow />
          <div className="relative z-20 mx-auto mt-2.5 h-[26px] w-[104px] rounded-full bg-ug-deep" aria-hidden="true" />
          <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{children}</div>
        </div>
      </div>
    </div>
  );
}

/** Frosted glass surface. */
export const glass = "rounded-[20px] border border-white/10 bg-white/[.05] backdrop-blur-md";

export function AppBar({ onBack, right, brand = true }: { onBack?: () => void; right?: ReactNode; brand?: boolean }) {
  return (
    <div className="relative z-10 flex h-12 items-center justify-between px-5">
      {onBack ? (
        <button type="button" onClick={onBack} aria-label="Back" className="-ml-2 grid h-10 w-14 place-items-center justify-start pl-2 rounded-full text-ug-ink hover:bg-white/5">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
      ) : (
        <span className="w-14" />
      )}
      <span className={`flex items-center gap-2 font-display text-[18px] font-semibold tracking-tight text-ug-ink ${brand ? "" : "invisible"}`}>
        <Orb size={18} /> Urithi
      </span>
      {right ?? (
        <span className="flex w-14 justify-end">
          <span className="whitespace-nowrap rounded-full border border-white/10 bg-white/[.06] px-2.5 py-1 text-[11px] font-semibold text-ug-muted">
            <span className="text-ug-ink">EN</span> · SW
          </span>
        </span>
      )}
    </div>
  );
}

/** A numbered sequence, so segmented steps are honest here. */
export function Steps({ step, total, name }: { step: number; total: number; name: string }) {
  return (
    <div className="px-5 pt-1">
      <div className="flex gap-1.5" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-1 flex-1 rounded-full ${i < step ? "bg-ug-violet shadow-[0_0_8px_rgba(184,146,90,.8)]" : "bg-white/10"}`} />
        ))}
      </div>
      <p className="mt-2 text-[13px] font-medium text-ug-muted">
        Step {step} of {total}: {name}
      </p>
    </div>
  );
}

export function TrustLine() {
  return (
    <p className="mt-auto flex items-center justify-center gap-1.5 px-6 py-3.5 text-center text-[12px] text-ug-muted/80">
      <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Urithi never asks for your PIN or a code sent to you
    </p>
  );
}

export function PrimaryButton(props: { children: ReactNode; onClick?: () => void; disabled?: boolean; type?: "button" | "submit" }) {
  return (
    <button
      type={props.type ?? "button"}
      onClick={props.onClick}
      disabled={props.disabled}
      className="min-h-[56px] w-full rounded-[14px] bg-ug-ink px-5 text-[17px] font-semibold text-ug-cotton shadow-[0_8px_24px_rgba(0,0,0,.35)] transition hover:bg-white active:scale-[.98] disabled:bg-white/10 disabled:text-ug-muted disabled:shadow-none"
    >
      {props.children}
    </button>
  );
}

export function SecondaryButton(props: { children: ReactNode; onClick?: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      className="min-h-[56px] w-full rounded-[14px] border border-white/10 bg-white/[.05] px-5 text-[17px] font-semibold text-ug-ink transition hover:bg-white/10 disabled:opacity-40"
    >
      {props.children}
    </button>
  );
}

/** Back-compat names used across the prototype. */
export const GoldButton = PrimaryButton;
export const GhostButton = SecondaryButton;

export function Pill({ tone, children }: { tone: "gold" | "emerald" | "coral" | "slate"; children: ReactNode }) {
  const t = {
    gold: "bg-[#261F15] text-[#E5CFA8]",
    emerald: "bg-[#261F15] text-ug-gold",
    coral: "bg-[#2A1815] text-[#F0B6AA]",
    slate: "bg-white/[.06] text-ug-muted",
  }[tone];
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${t}`}>{children}</span>;
}

export function SimNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-r-lg border-l-2 border-ug-turmeric/70 bg-ug-turmeric/[.07] px-3 py-2 text-[12px] leading-snug text-[#E5CFA8]/90">
      Simulated: {children}
    </p>
  );
}

export const STATUS_TONE: Record<string, "gold" | "emerald" | "coral" | "slate"> = {
  draft: "slate",
  family_notice: "gold",
  on_hold: "coral",
  in_review: "gold",
  approved: "emerald",
  payout_pending: "gold",
  paid: "emerald",
  routed_in_person: "slate",
};
