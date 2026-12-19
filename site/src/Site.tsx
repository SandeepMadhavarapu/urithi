import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import FeaturePhone from "./FeaturePhone";
import { LanguageToggle, useLanguage } from "./language";
import { estateTotal, sampleClaim, shares } from "./sample-claim";
import {
  asset,
  BabaCard,
  Brand,
  Icon,
  journey,
  money,
  Payout,
  payoutSteps,
  StatusBar,
  Tag,
  Timeline,
} from "./urithi";

function SectionHeading({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <header className="section-heading">
      <div className="kicker">{t(label)}</div>
      <h2>{t(title)}</h2>
      {children && <p>{children}</p>}
    </header>
  );
}

function SiteHeader() {
  const { t } = useLanguage();
  return (
    <header className="site-header">
      <div className="wrap nav">
        <a href="#top" aria-label={t("Urithi home")}>
          <Brand />
        </a>
        <nav aria-label={t("Product sections")}>
          <a href="#how-it-works">{t("How it works")}</a>
          <a href="#family">{t("For families")}</a>
          <a href="#safety">{t("Safety")}</a>
        </nav>
        <div className="nav-actions">
          <a
            className="nav-github"
            href="https://github.com/SandeepMadhavarapu/urithi"
            aria-label={t("Urithi on GitHub")}
          >
            GitHub
          </a>
          <LanguageToggle />
          <Link className="button button-outline nav-cta" to="/app">
            {t("View the prototype")} <Icon name="chevron" size={15} />
          </Link>
        </div>
      </div>
    </header>
  );
}

function PrototypeBar() {
  const { t } = useLanguage();
  return (
    <nav className="prototype-bar" aria-label={t("Prototype shortcut")}>
      <div className="wrap prototype-bar-inner">
        <a href="#top" aria-label={`Urithi, ${t("Back to top")}`}>
          <Brand small />
        </a>
        <Link className="button button-outline" to="/app/welcome">
          {t("Open the prototype")}
        </Link>
      </div>
    </nav>
  );
}

function AmountSentence({
  message,
  amount,
  accent = false,
}: {
  message: string;
  amount: number;
  accent?: boolean;
}) {
  const { t } = useLanguage();
  const [before, after] = t(message).split("{amount}");
  return (
    <>
      {before}
      <span className={`amount${accent ? " amount-accent" : ""}`}>{money(amount)}</span>
      {after}
    </>
  );
}

/** Opens the 1:52 story film (film.mp4, served next to this page) in a dialog. */
function FilmButton() {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const close = () => {
    video.current?.pause();
    dialog.current?.close();
  };
  return (
    <>
      <button
        type="button"
        className="button button-outline"
        onClick={() => {
          dialog.current?.showModal();
          void video.current?.play().catch(() => undefined);
        }}
      >
        {t("Watch the film")} <span className="film-length">1:52</span>
      </button>
      <dialog
        ref={dialog}
        className="film-dialog"
        aria-label={t("Baba’s last gift, a 1 minute 52 second film")}
        onClick={(event) => event.target === dialog.current && close()}
        onClose={() => video.current?.pause()}
      >
        <video ref={video} src="film.mp4" controls playsInline preload="none" />
        <button type="button" className="film-close" onClick={close}>
          {t("Close")}
        </button>
      </dialog>
    </>
  );
}

function Hero() {
  const { language, t } = useLanguage();
  return (
    <section className="hero wrap" aria-labelledby="hero-title">
      <div className="hero-copy">
        <h1 id="hero-title">
          {language === "sw" ? (
            t("What Baba saved should reach his family.")
          ) : (
            <>
              What Baba
              <br className="desktop-break" /> saved should
              <br className="desktop-break" /> reach his family.
            </>
          )}
        </h1>
        <p>
          <AmountSentence
            message="A prototype for claiming a loved one’s mobile-money balance of up to {amount} from your phone. The design aims for about 15 minutes, without a shop visit."
            amount={30000}
          />
        </p>
        <div className="hero-actions">
          <Link className="button button-primary" to="/app/welcome">
            <Icon name="play" size={17} /> {t("Watch Grace’s claim")}
          </Link>
          <FilmButton />
        </div>
        <div className="hero-proof">
          <Icon name="shield" size={15} />
          <span>
            {t("Payout flow tested end to end against the Daraja sandbox · Synthetic data · Open source")}
          </span>
        </div>
        <p className="hero-sandbox-note">
          {t(
            "A sandbox payout completed end to end and was confirmed by a status check. The payout in this demo is simulated; no real money moves.",
          )}
        </p>
      </div>
      <div className="hero-figure">
        <div className="hero-stage">
          <div className="stage-orbit" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <span className="stage-cross cross-top" aria-hidden="true" />
          <span className="stage-cross cross-bottom" aria-hidden="true" />
          <div className="device hero-device">
            <div className="device-screen">
              <StatusBar />
              <div className="hero-device-nav">
                <Brand small />
                <span>{t("Claim {reference}", sampleClaim)}</span>
              </div>
              <BabaCard progress={4} />
              <Payout hero />
              <div className="phone-home" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Journey() {
  const { t } = useLanguage();
  const [active, setActive] = useState(0);
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    const update = () => {
      const mobile = window.matchMedia("(max-width: 700px)").matches;
      const line = window.innerHeight * (mobile ? 0.79 : 0.53);
      let next = 0;
      stepRefs.current.forEach((node, i) => {
        if (node && node.getBoundingClientRect().top < line) next = i;
      });
      setActive(next);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  const current = journey[active];
  return (
    <section className="section wrap" id="how-it-works">
      <SectionHeading label="02 / Grace’s claim" title="Six steps to claim a balance.">
        {t(
          "In this example, {deceased} left {amount} on his phone. Follow his daughter {claimant} through the claim.",
          { ...sampleClaim, amount: money(estateTotal) },
        )}
      </SectionHeading>
      <div className="journey-grid">
        <div className="journey-visual">
          <div className="device journey-device">
            <div className="device-screen">
              <StatusBar />
              <div className="journey-brand">
                <Brand small />
              </div>
              <BabaCard progress={[0, 0, 0, 1, 2, 2][active]} />
              <div className="journey-preview" key={current.id}>
                <div className="preview-icon">
                  <Icon name={current.icon} size={23} />
                </div>
                <small>
                  {t("Step {current} of {total}")
                    .replace("{current}", String(active + 1))
                    .replace("{total}", String(journey.length))}
                </small>
                <h3>{t(current.preview)}</h3>
                <ul>
                  {current.options.map((option, i) => (
                    <li key={option}>
                      {t(option)}
                      {i === (active === 1 ? 1 : 0) && <Icon name="check" size={15} />}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="phone-home" aria-hidden="true" />
            </div>
          </div>
        </div>
        <ol className="journey-list">
          {journey.map((item, i) => (
            <li
              ref={(node) => {
                stepRefs.current[i] = node;
              }}
              className={i === active ? "current" : ""}
              key={item.id}
            >
              <div className="step-count">{String(i + 1).padStart(2, "0")}</div>
              <div className="step-detail">
                <div className="kicker">{t(item.name)}</div>
                <h3>{t(item.title)}</h3>
                <p>{t(item.copy)}</p>
                <Link className="text-link" to={`/app/${item.id}`}>
                  {t("Try this step")} <Icon name="chevron" size={16} />
                </Link>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Register() {
  const { t } = useLanguage();
  return (
    <section className="section wrap section-split" id="family">
      <SectionHeading label="03 / The family register" title="Families are not one person.">
        {t("See each person’s share, including the money protected for Peter.")}
      </SectionHeading>
      <div className="panel register">
        <div className="panel-heading">
          <div>
            <h3>{t("Family register")}</h3>
            <small>{sampleClaim.deceased}</small>
          </div>
          <span className="amount">{money(estateTotal)}</span>
        </div>
        <div className="share-bar" aria-hidden="true">
          {shares.map(({ name, amount }) => (
            <i key={name} style={{ flexGrow: amount }} />
          ))}
        </div>
        <ul>
          {shares.map(({ name, role, amount, protected: isProtected }, i) => (
            <li key={name}>
              <span className={`share-avatar share-${i}`}>
                {isProtected ? <Icon name="lock" size={15} /> : name[0]}
              </span>
              <div>
                <strong>{name}</strong>
                <small>{t(role)}</small>
              </div>
              <span className="amount">{money(amount)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Fraud() {
  const { t } = useLanguage();
  return (
    <section className="section wrap" id="safety">
      <SectionHeading label="04 / Claim safety" title="Fraud stops here." />
      <div className="two-up">
        {[false, true].map((stranger) => (
          <article
            key={String(stranger)}
            className={`panel fraud-card${stranger ? " fraud-warning" : ""}`}
          >
            <div className="panel-heading">
              <div className="fraud-person">
                {stranger ? (
                  <span className="share-avatar">
                    <Icon name="face" />
                  </span>
                ) : (
                  <img src={asset("grace")} alt={t("Sample portrait of Grace")} />
                )}
                <div>
                  <h3>{t(stranger ? "A stranger’s claim" : "Grace’s claim")}</h3>
                  <small>{t(stranger ? "Unverified claimant" : "Daughter of Josephat")}</small>
                </div>
              </div>
              {stranger ? (
                <span className="stamp">{t("Blocked")}</span>
              ) : (
                <Tag>
                  <Icon name="check" size={14} /> {t("Verified")}
                </Tag>
              )}
            </div>
          </article>
        ))}
      </div>
      <FraudSimulator />
    </section>
  );
}

const fraudScenarios = [
  {
    id: "face",
    label: "Reuse a face from another claim",
    reason: "This face was already used on another claim.",
  },
  {
    id: "sim",
    label: "Swap the SIM yesterday",
    reason: "The SIM changed 20 hours ago.",
  },
  {
    id: "claim",
    label: "Claim while Grace's claim is open",
    reason: "Grace already has an open claim for Josephat.",
  },
  {
    id: "notice",
    label: "Skip the family notice",
    reason: "The family notice was not sent.",
  },
] as const;

function FraudSimulator() {
  const { t } = useLanguage();
  const [enabled, setEnabled] = useState({
    face: false,
    sim: false,
    claim: false,
    notice: false,
  });
  const activeReasons = fraudScenarios.filter(({ id }) => enabled[id]);
  const blocked = activeReasons.length > 0;
  const status = t(blocked ? "BLOCKED: nothing paid" : "Ready for review");
  const reviewNote = t("This claim would still need two staff approvals before any money moves.");

  return (
    <div className="section-detail" id="fraud-simulator">
      <header className="section-detail-heading">
        <h3>{t("Try to cheat it.")}</h3>
        <p>
          <AmountSentence
            message="You’re a stranger trying to claim Josephat’s {amount}. Turn on a scenario to see how the rules engine responds."
            amount={estateTotal}
            accent
          />
        </p>
      </header>
      <div className="two-up fraud-simulator">
        <div className="panel fraud-controls">
          <fieldset>
            <legend>{t("Your claim attempt")}</legend>
            {fraudScenarios.map(({ id, label }) => (
              <label className="fraud-switch-row" key={id}>
                <span>{t(label)}</span>
                <input
                  className="sr-only"
                  type="checkbox"
                  role="switch"
                  checked={enabled[id]}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setEnabled((current) => ({ ...current, [id]: checked }));
                  }}
                />
                <span className="fraud-switch" aria-hidden="true" />
              </label>
            ))}
          </fieldset>
        </div>

        <div className="panel fraud-engine" data-blocked={blocked}>
          <div className="panel-heading">
            <h4>
              <Icon name="activity" size={18} /> {t("Rules engine")}
            </h4>
            <Tag>{t("Simulation")}</Tag>
          </div>
          <div className="fraud-decision">
            <small>{t("Claim decision")}</small>
            <strong>{status}</strong>
          </div>
          <div className="sr-only" role="status" aria-atomic="true">
            {status}.{" "}
            {blocked ? activeReasons.map(({ reason }) => t(reason)).join(" ") : reviewNote}
          </div>
          <div className="fraud-reveal" data-open={!blocked} aria-hidden={blocked}>
            <div>
              <p className="fraud-review-note">{reviewNote}</p>
            </div>
          </div>
          <ul className="fraud-reasons" aria-label={t("Blocking reasons")} aria-hidden={!blocked}>
            {fraudScenarios.map(({ id, reason }) => (
              <li
                className="fraud-reveal"
                data-open={enabled[id]}
                aria-hidden={!enabled[id]}
                key={id}
              >
                <div>
                  <p>
                    <Icon name="check" size={16} /> {t(reason)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

const audit = [
  ["09:37:02", "Record matched", "44ad…ea7f"],
  ["09:39:16", "Identity verified", "fc81…01cb"],
  ["09:43:28", "Family notice queued", "195e…bfa1"],
  ["09:44:50", "Maker decision signed", "5da2…30bb"],
  ["09:46:10", "Checker decision signed", "a65e…2991"],
  ["09:49:05", "Payout status confirmed", "ef4a…90b7"],
] as const;

function Behind() {
  const { t } = useLanguage();
  const ref = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setStarted(true);
          observer.disconnect();
        }
      },
      { threshold: 0.28 },
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return (
    <section className="section wrap" id="staff-review">
      <SectionHeading label="08 / Staff review and payouts" title="Two people, always.">
        {t("One person prepares the decision. Another checks it.")}
      </SectionHeading>
      <StaffPreview />
      <div className="section-detail">
        <header className="section-detail-heading">
          <h3>{t("Behind the screen: audit and payout.")}</h3>
        </header>
        <div className="audit-grid" ref={ref}>
          <div className={`panel audit ${started ? "audit-started" : ""}`}>
            <div className="panel-heading">
              <div>
                <h4>{t("Signed audit log")}</h4>
                <small>{t("Claim {reference} · Sample events", sampleClaim)}</small>
              </div>
              <Icon name="activity" />
            </div>
            <ul>
              {audit.map(([time, text, hash], i) => (
                <li key={hash} style={{ animationDelay: `${i * 260}ms` }}>
                  <time>{time}</time>
                  <span>{t(text)}</span>
                  <small title={t("Sample signature {hash}").replace("{hash}", hash)}>{hash}</small>
                </li>
              ))}
            </ul>
          </div>
          <div className="panel payout-timeline">
            <div className="panel-heading">
              <h4>{t("Payout timeline")}</h4>
              <Tag variant="good">{t("Simulated")}</Tag>
            </div>
            <Timeline items={payoutSteps} times={["09:47", "09:48", "09:48", "09:49", "09:49"]} />
          </div>
        </div>
      </div>
    </section>
  );
}

function StaffPreview() {
  const { t } = useLanguage();
  return (
    <div className="panel staff-preview">
      <div className="staff-top">
        <Brand small />
        <span>{t("Staff console / Risk and review")}</span>
        <Tag>{t("Demo workspace")}</Tag>
      </div>
      <div className="staff-grid">
        <div className="staff-queue">
          <h3>{t("Risk queue")}</h3>
          <div className="queue-row selected">
            <strong>{sampleClaim.claimant}</strong>
            <small>{t("{reference} · Ready for review", sampleClaim)}</small>
          </div>
          <div className="queue-row">
            <strong>{t("Unverified claimant")}</strong>
            <small className="warning-text">{t("UR-02483 · Blocked")}</small>
          </div>
        </div>
        <div className="staff-match">
          <h3>{t("Identity comparison")}</h3>
          <div className="match-photos">
            <figure>
              <img src={asset("grace")} alt={t("Grace’s sample ID portrait")} />
              <figcaption>{t("National ID")}</figcaption>
            </figure>
            <figure>
              <img src={asset("grace")} alt={t("Grace’s sample selfie")} />
              <figcaption>{t("Live selfie")}</figcaption>
            </figure>
          </div>
          <Tag variant="good">
            <Icon name="check" size={14} /> {t("97% demo match")}
          </Tag>
        </div>
        <div className="staff-approvals">
          <h3>{t("Separate approvals")}</h3>
          <Timeline items={["Maker · Amina O.", "Checker · David K."]} times={["09:44", "09:46"]} />
          <Link className="text-link" to="/app/staff-queue">
            {t("Explore staff review")} <Icon name="chevron" size={16} />
          </Link>
        </div>
      </div>
    </div>
  );
}

function AnyPhone() {
  const { t } = useLanguage();
  return (
    <section className="section wrap section-split any-phone">
      <SectionHeading label="05 / Access" title="Works on any phone.">
        {t("The design uses USSD and SMS so a smartphone or data bundle would not be required.")}
      </SectionHeading>
      <div className="panel access-panel">
        <FeaturePhone />
        <div className="sms-card">
          <Tag>
            <Icon name="message" size={14} /> {t("Sample SMS")}
          </Tag>
          <p>
            {t(
              "Hi Wanjiru. Grace has started a claim for Josephat’s savings. If anything looks wrong, you can ask us to pause the claim.",
            )}
          </p>
          <Link className="text-link" to="/app/objection">
            {t("View the family notice")} <Icon name="chevron" size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}

const adapterBranches = [
  [
    [
      "Payout rail",
      "Daraja B2C + Transaction Status",
      "Tested against the Daraja sandbox",
      "wallet",
    ],
    ["Death register", "CRVS registry search", "Adapter ready", "file"],
    ["National ID", "IPRS via KYC provider", "Adapter ready", "people"],
  ],
  [
    ["SIM-swap check", "CAMARA SimSwap", "Adapter ready", "shield"],
    ["Live selfie and face match", "", "Adapter ready", "face"],
    ["SMS and USSD notices", "", "Simulated", "message"],
  ],
] as const;

function Integrations() {
  const { t } = useLanguage();
  return (
    <section className="section wrap" id="integrations">
      <SectionHeading label="06 / System integrations" title="Built to plug in.">
        {t(
          "The prototype uses simulated external checks. In the design, a claim waits or goes to staff if a system is down.",
        )}
      </SectionHeading>
      <figure
        className="panel adapter-map"
        aria-label={t("Six outside systems connected to Urithi through adapters")}
      >
        <div className="adapter-hub">
          <Brand />
          <small>{t("Adapter layer")}</small>
        </div>
        {adapterBranches.map((branch, i) => (
          <ul key={i} className={`adapter-branch adapter-branch-${i === 0 ? "left" : "right"}`}>
            {branch.map(([name, service, status, icon]) => (
              <li className="adapter-node" key={name}>
                <div className="adapter-node-title">
                  <span className="adapter-icon">
                    <Icon name={icon} size={18} />
                  </span>
                  <div>
                    <h3>{t(name)}</h3>
                    {service && <small>{t(service)}</small>}
                  </div>
                </div>
                <Tag variant={icon === "wallet" ? "good" : undefined}>{t(status)}</Tag>
              </li>
            ))}
          </ul>
        ))}
      </figure>
      <a
        className="text-link"
        href="https://github.com/SandeepMadhavarapu/urithi/blob/main/docs/INTEGRATIONS.md"
      >
        {t("Read the sandbox test notes")} <Icon name="chevron" size={16} />
      </a>
      <div className="adapter-safeguards">
        {(
          [
            [
              "Money moves once",
              "Payouts are confirmed by a status check, never by a callback alone.",
              "wallet",
            ],
            [
              "Outage-safe",
              "If a registry is down, the claim waits or goes to a Help Point.",
              "clock",
            ],
            ["Auditable", "Every decision is signed and replayable.", "file"],
          ] as const
        ).map(([title, copy, icon]) => (
          <article key={title} className="panel adapter-safeguard">
            <span className="adapter-icon">
              <Icon name={icon} size={18} />
            </span>
            <h3>{t(title)}</h3>
            <p>{t(copy)}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function Pilot() {
  const { t } = useLanguage();
  const phases = [
    ["Weeks 1–4", "Sandbox and policy review"],
    ["Weeks 5–8", "Staff-assisted pilot in one region, balances up to KSh 30,000"],
    ["Weeks 9–12", "Measure and decide"],
  ] as const;
  return (
    <section className="section wrap" aria-labelledby="pilot-title" id="pilot">
      <header className="section-heading">
        <div className="kicker">{t("Proposed pilot")}</div>
        <h2 id="pilot-title">{t("A 90-day pilot.")}</h2>
      </header>
      <div className="panel pilot-plan">
        <ol className="pilot-timeline">
          {phases.map(([weeks, phase]) => (
            <li key={weeks}>
              <span>{t(weeks)}</span>
              <h3>{t(phase)}</h3>
            </li>
          ))}
        </ol>
        <div className="pilot-measures">
          <h3>{t("What the pilot would track")}</h3>
          <ul>
            {[
              "Days to payout",
              "Shop visits avoided",
              "Claims blocked as fraud",
              "Family objections",
            ].map((metric) => (
              <li key={metric}>
                <Tag>{t(metric)}</Tag>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function AuthorNote() {
  const { t } = useLanguage();
  return (
    <section
      className="section wrap section-split author-note"
      aria-labelledby="author-title"
      id="why-i-built-this"
    >
      <header className="section-heading">
        <h2 id="author-title">{t("Why I built this.")}</h2>
      </header>
      <div>
        <p>
          {t(
            "I’m Sandeep Madhavarapu, a Kenyan computer science student at George Mason University. In Kenya, families lose time and money trying to claim even a small balance left by someone they love.",
          )}
        </p>
        <p>
          {t(
            "I designed and prototyped Urithi to explore a simpler way. Anyone can try the demo with sample data.",
          )}
        </p>
        <ul className="author-links" aria-label={t("Contact Sandeep Madhavarapu")}>
          <li>
            <a className="text-link" href="https://www.linkedin.com/in/sandeepmadhavarapu">
              LinkedIn
            </a>
          </li>
          <li>
            <a className="text-link" href="https://github.com/SandeepMadhavarapu/urithi">
              GitHub
            </a>
          </li>
          <li>
            <a className="text-link" href="mailto:madhavarapusandeep@gmail.com">
              {t("Email")}
            </a>
          </li>
        </ul>
      </div>
    </section>
  );
}

export default function Site() {
  const { t } = useLanguage();
  return (
    <div className="site" id="top">
      <SiteHeader />
      <main>
        <Hero />
        <PrototypeBar />
        <section className="problem" aria-labelledby="problem-title">
          <div className="wrap">
            <div className="kicker">{t("01 / The cost of waiting")}</div>
            <h2 className="amount amount-accent" id="problem-title">
              {t("KSh 3.2 billion")}
            </h2>
            <p>{t("M-PESA funds surrendered as unclaimed assets, as at November 2024 (UFAA).")}</p>
            <div className="problem-friction">
              <span>{t("3 trips to a shop")}</span>
              <span>{t("2 days off work")}</span>
              <span>{t("School fees due Monday")}</span>
            </div>
          </div>
        </section>
        <section className="wrap operator-impact" aria-labelledby="operator-title">
          <header className="section-heading">
            <h2 id="operator-title">{t("Why it matters to an operator.")}</h2>
          </header>
          <div className="operator-cards">
            <article className="panel">
              <h3>{t("Fewer shop visits")}</h3>
              <p>
                {t(
                  "If piloted, claims from home could reduce manual work for agents and service centres.",
                )}
              </p>
            </article>
            <article className="panel">
              <h3>{t("Trust")}</h3>
              <p>{t("Families could track payouts and see what is protected for children.")}</p>
            </article>
            <article className="panel">
              <h3>{t("Less unclaimed money")}</h3>
              <p>{t("More small balances could reach families instead of being surrendered.")}</p>
            </article>
          </div>
        </section>
        <Journey />
        <Register />
        <Fraud />
        <AnyPhone />
        <Integrations />
        <section className="section wrap">
          <SectionHeading label="07 / Test results" title="Proof, not promises" />
          <ul className="proof-results">
            {[
              [
                "20,000,000",
                "Simulated payout settlements across 20 failure patterns. Every one was paid exactly once or sent to a person.",
              ],
              [
                "10,000,000",
                "Synthetic test cases across ten backend suites. One found a real ledger bug, now fixed.",
              ],
              [
                "1,228,800",
                "Claim combinations checked by the rules engine; 208 reach staff review.",
              ],
              ["10,000", "Payout replays, with 0 double payments."],
              [
                "10,000",
                "Reservation histories, 30,000 database reservations, no double reservation.",
              ],
              ["15 of 15", "Deliberate bugs caught by targeted tests."],
              ["22", "Payout model states, with all 69 transitions checked."],
              ["2,048", "Family splits computed to the exact cent."],
              ["260", "Times the server was killed mid-payout, at every step, then recovered: never paid twice."],
              ["0", "Server errors when 10,000 duplicate payment callbacks raced on a real Postgres database. The first run found 7,999; fixed."],
              ["194", "Automated tests (14 on a real Postgres), with 100% coverage of the payout and integration code, plus 12 end-to-end browser tests."],
            ].map(([figure, caption]) => (
              <li key={caption}>
                <Tag>{t("Lab result")}</Tag>
                <strong>{t(figure)}</strong>
                <p>{t(caption)}</p>
              </li>
            ))}
          </ul>
          <p className="proof-source">
            {t("Every number comes from an open test suite.")}{" "}
            <a href="https://github.com/SandeepMadhavarapu/urithi">{t("Run it yourself.")}</a>
          </p>
          <nav className="proof-evidence" aria-label={t("Evidence")}>
            <a href="https://urithi-app.vercel.app">{t("Open the app")}</a>
            <a href="https://github.com/SandeepMadhavarapu/urithi/tree/main/labs/enterprise">{t("Staff desk demo")}</a>
            <a href="https://github.com/SandeepMadhavarapu/urithi/blob/main/labs/ledger-20m/README.md">{t("20 million settlement kit")}</a>
            <a href="https://github.com/SandeepMadhavarapu/urithi/blob/main/labs/backend-10m/README.md">{t("10 million case test kit")}</a>
            <a href="https://github.com/SandeepMadhavarapu/urithi/blob/main/labs/security/README.md">{t("Security lab report")}</a>
            <a href="https://github.com/SandeepMadhavarapu/urithi/blob/main/labs/family/README.md">{t("Family lab report")}</a>
            <a href="https://github.com/SandeepMadhavarapu/urithi/blob/main/tests/integrations/recorded/sandbox-2026-12-12.json">{t("Recorded Daraja sandbox callbacks")}</a>
            <a href="https://github.com/SandeepMadhavarapu/urithi/blob/main/docs/LOAD-TEST.md">{t("Load test report")}</a>
            <a href="https://github.com/SandeepMadhavarapu/urithi/blob/main/docs/DPIA.md">{t("Data protection assessment")}</a>
            <a href="engine.html">{t("Full engine demo")}</a>
          </nav>
        </section>
        <Behind />
        <Pilot />
        <AuthorNote />
        <section className="closing" aria-label={t("A Swahili proverb")}>
          <div className="wrap">
            <Brand small />
            <blockquote lang="sw">Urithi wa baba ni amani ya familia.</blockquote>
            <p>{t("A father’s inheritance is the peace of the family.")}</p>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="wrap">
          <a href="#top" aria-label={`Urithi, ${t("Back to top")}`}>
            <Brand small />
          </a>
          <p>
            {t(
              "Designed and prototyped independently by Sandeep Madhavarapu. Not affiliated with or endorsed by Safaricom. All claim data is synthetic.",
            )}
          </p>
          <a className="back-top" href="engine.html">
            {t("Full engine demo")}
          </a>
          <Link className="back-top" to="/logo">
            {t("Logo study")}
          </Link>
          <a className="back-top" href="#top">
            {t("Back to top")}
          </a>
        </div>
      </footer>
    </div>
  );
}
