import { type ReactNode } from "react";
import LogoMark, { VerifiedSeal } from "./LogoMark";
import { useLanguage } from "./language";
import { estateTotal, payoutToGrace, protectedAmount, sampleClaim } from "./sample-claim";

const images = import.meta.glob("./assets/*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
export const asset = (name: string) => images[`./assets/${name}.webp`] ?? "";
export const money = (amount: number) => `KSh ${amount.toLocaleString("en-KE")}`;

const icons = {
  play: <path d="m9 5 12 7-12 7Z" />,
  check: <path d="m5 12 4 4L19 6" />,
  shield: (
    <>
      <path d="M12 22s7-3 7-9V5l-7-3-7 3v8c0 6 7 9 7 9Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 1 1 8 0v4m-4 4v2" />
    </>
  ),
  chevron: <path d="m9 18 6-6-6-6" />,
  back: <path d="m15 18-6-6 6-6" />,
  people: (
    <>
      <circle cx="9" cy="7" r="3" />
      <path d="M3 20v-2a6 6 0 0 1 12 0v2m2-16a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 4v2" />
    </>
  ),
  wallet: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M16 10h5v4h-5a2 2 0 0 1 0-4Z" />
    </>
  ),
  file: (
    <>
      <path d="M6 3h8l4 4v14H6Zm8 0v5h4M9 12h6m-6 4h6" />
    </>
  ),
  face: (
    <>
      <path d="M8 3H4v4m12-4h4v4M4 17v4h4m12-4v4h-4m-7-6a4 4 0 0 0 6 0M9 9h.01M15 9h.01" />
    </>
  ),
  message: <path d="M21 5H3v12h4v4l5-4h9Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  x: <path d="m6 6 12 12M18 6 6 18" />,
  activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  pause: <path d="M9 5v14M15 5v14" />,
};

export function Icon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  );
}

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className={`brand${small ? " brand-small" : ""}`}>
      <LogoMark size={small ? 18 : 28} />
      Urithi
    </span>
  );
}

export function StatusBar() {
  return (
    <div className="status-bar" aria-hidden="true">
      <span>9:41</span>
      <svg width="49" height="12" viewBox="0 0 49 12" fill="currentColor">
        <path d="M0 10V7h2v3Zm3 0V5h2v5Zm3 0V3h2v7Zm3 0V1h2v9Z" />
        <path d="M17 4a9 9 0 0 1 12 0l-1 1.5a7 7 0 0 0-10 0Zm2.4 2.5a5.6 5.6 0 0 1 7.2 0L25.3 8a3.5 3.5 0 0 0-4.6 0Zm2.2 2.6a2.5 2.5 0 0 1 2.8 0L23 10.5Z" />
        <rect x="34" y="2" width="12" height="8" rx="2" stroke="currentColor" fill="none" />
        <rect x="36" y="4" width="8" height="4" rx=".7" />
        <path d="M48 4h1v4h-1Z" />
      </svg>
    </div>
  );
}

export function BabaCard({
  progress,
  accent = "none",
}: {
  progress: number;
  accent?: "estate" | "progress" | "none";
}) {
  const { t } = useLanguage();
  return (
    <div className="baba-card">
      <div className="baba-person">
        <img src={asset("baba")} alt={t("Sample portrait of Josephat")} />
        <div>
          <small>{t("In memory of Baba")}</small>
          <strong>{sampleClaim.deceased}</strong>
        </div>
        <div className="baba-estate">
          <small>{t("Estate")}</small>
          <span className={`amount${accent === "estate" ? " amount-accent" : ""}`}>
            {money(estateTotal)}
          </span>
        </div>
      </div>
      <ol className="baba-progress" aria-label={t("Claim progress")}>
        {["Record", "ID", "Family", "Review"].map((name, i) => (
          <li
            key={name}
            className={
              i < progress
                ? `complete${i === progress - 1 && accent === "progress" ? " milestone" : ""}`
                : ""
            }
          >
            <i aria-hidden="true" />
            {t(name)}
            {i < progress && <span className="sr-only"> {t("complete")}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Protected() {
  const { t } = useLanguage();
  return (
    <div className="protected">
      <span className="protected-icon">
        <Icon name="lock" size={16} />
      </span>
      <div>
        <strong>{t("Protected for Peter")}</strong>
        <small>{t("Set aside for school fees")}</small>
      </div>
      <span className="amount">{money(protectedAmount)}</span>
    </div>
  );
}

function PayoutSeal() {
  const { t } = useLanguage();
  return (
    <div className="payout-seal">
      <VerifiedSeal />
      <span>{t("Urithi · Sample verification seal")}</span>
    </div>
  );
}

function PayoutReceipt() {
  const { t } = useLanguage();
  return (
    <details className="payout-receipt">
      <summary>{t("View payout receipt")}</summary>
      <div className="receipt-body">
        <h3>{t("Payout receipt")}</h3>
        <dl>
          <div>
            <dt>{t("Claim reference")}</dt>
            <dd>{sampleClaim.reference}</dd>
          </div>
          <div>
            <dt>{t("Estate total")}</dt>
            <dd className="amount">{money(estateTotal)}</dd>
          </div>
          <div>
            <dt>{t("Sent to {claimant}", sampleClaim)}</dt>
            <dd className="amount">{money(payoutToGrace)}</dd>
          </div>
          <div>
            <dt>{t("Protected for Peter")}</dt>
            <dd className="amount">{money(protectedAmount)}</dd>
          </div>
        </dl>
        <small>{t("This transfer includes Grace’s, Wanjiru’s and Daniel’s shares.")}</small>
        <PayoutSeal />
        <small>{t("Sample receipt · No money moved")}</small>
      </div>
    </details>
  );
}

export function Payout({ hero = false }: { hero?: boolean }) {
  const { t } = useLanguage();
  return (
    <div className={`payout ${hero ? "payout-hero" : ""}`}>
      <div className="payout-photo">
        <img src={asset("school")} alt={t("Peter walking through his school gate")} />
        <span>
          <Icon name="check" size={12} /> {t("Sample payout confirmed")}
        </span>
      </div>
      <div className="payout-copy">
        <h2>{t("Light passed on safely.")}</h2>
        <div className="payout-value">
          <span className="amount amount-accent">{money(payoutToGrace)}</span>
          <span className="payout-recipient">{t("sent to Grace")}</span>
        </div>
        <p>{t("Includes the shares for Grace, Wanjiru and Daniel.")}</p>
      </div>
      <Protected />
      {!hero && (
        <div className="payout-verification">
          <PayoutSeal />
          <PayoutReceipt />
        </div>
      )}
    </div>
  );
}

export const journey = [
  {
    name: "Relationship",
    id: "relationship",
    icon: "people",
    title: "Start with who he was to you.",
    copy: "Grace tells us Josephat was her father. She can begin from home, with no trip to a shop.",
    preview: "How were you related to Baba?",
    options: ["Child", "Spouse", "Other relative"],
  },
  {
    name: "Balance",
    id: "balance",
    icon: "wallet",
    title: "An estimate is enough.",
    copy: "Choose a balance range. Urithi is designed for small mobile-money balances up to KSh 30,000.",
    preview: "About how much was on his phone?",
    options: ["Under KSh 5,000", "KSh 5,000 to KSh 20,000", "KSh 20,001 to KSh 30,000"],
  },
  {
    name: "Death record",
    id: "death-record",
    icon: "file",
    title: "Check the record, not a folder.",
    copy: "Grace enters the death record number so the record can be checked against Josephat’s details.",
    preview: "Find the death record.",
    options: ["Record number · DRC-02481", "County · Kiambu"],
  },
  {
    name: "Verify you",
    id: "verify",
    icon: "face",
    title: "Make sure it’s really Grace.",
    copy: "Grace checks her ID and takes a live selfie. She’s never asked for a mobile-money PIN.",
    preview: "Verify your identity.",
    options: ["National ID · Ready", "Live selfie · Ready"],
  },
  {
    name: "Promise",
    id: "promise",
    icon: "shield",
    title: "Make a promise to the family.",
    copy: "Grace confirms the information is true and that she’s told us who else should be included.",
    preview: "Make your declaration.",
    options: ["The details I gave are true.", "I have listed the family members."],
  },
  {
    name: "Family notice",
    id: "family-notice",
    icon: "message",
    title: "Give everyone a chance to speak.",
    copy: "Family members get a free SMS. They can read the notice or raise a concern before any money moves.",
    preview: "Notify the family.",
    options: ["Wanjiru · SMS", "Daniel · SMS", "Peter · Protected"],
  },
] as const;

export const payoutSteps = ["Prepared", "Sent once", "Result received", "Status confirmed", "Paid"];

export function Timeline({
  items,
  times,
  active = items.length,
  highlight = false,
}: {
  items: string[];
  times?: string[];
  active?: number;
  highlight?: boolean;
}) {
  const { t } = useLanguage();
  return (
    <ol className="timeline">
      {items.map((item, i) => (
        <li
          key={item}
          className={
            i < active ? `complete${i === active - 1 && highlight ? " milestone" : ""}` : ""
          }
        >
          <i aria-hidden="true">{i < active && <Icon name="check" size={12} />}</i>
          <span>{t(item)}</span>
          {times && <small>{times[i]}</small>}
        </li>
      ))}
    </ol>
  );
}

export function Tag({
  children,
  variant = "",
}: {
  children: ReactNode;
  variant?: "good" | "warning" | "";
}) {
  return <span className={`tag ${variant}`}>{children}</span>;
}
