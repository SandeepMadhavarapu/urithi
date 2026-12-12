import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import {
  asset,
  BabaCard,
  Brand,
  estateTotal,
  Icon,
  journey,
  money,
  Payout,
  payoutSteps,
  shares,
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
  return (
    <header className="section-heading">
      <div className="kicker">{label}</div>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </header>
  );
}

function SiteHeader() {
  return (
    <header className="site-header">
      <div className="wrap nav">
        <a href="#top" aria-label="Urithi home">
          <Brand />
        </a>
        <nav aria-label="Product sections">
          <a href="#how-it-works">How it works</a>
          <a href="#family">For families</a>
          <a href="#safety">Safety</a>
        </nav>
        <div className="nav-actions">
          <a
            className="nav-github"
            href="https://github.com/SandeepMadhavarapu/urithi"
            aria-label="Urithi source code on GitHub"
          >
            GitHub
          </a>
          <Link className="button button-outline nav-cta" to="/app">
            View the prototype <Icon name="chevron" size={15} />
          </Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="hero wrap" aria-labelledby="hero-title">
      <div className="hero-copy">
        <h1 id="hero-title">
          What Baba
          <br className="desktop-break" /> saved should
          <br className="desktop-break" /> reach his family.
        </h1>
        <p>
          Claim a loved one’s mobile-money balance of up to{" "}
          <span className="amount">{money(30000)}</span> from your phone in about 15 minutes. No
          queue. No folder.
        </p>
        <div className="hero-actions">
          <a className="button button-primary" href="#how-it-works">
            <Icon name="play" size={17} /> Watch Grace’s claim
          </a>
          <Link className="button button-outline" to="/app">
            Open the live prototype
          </Link>
        </div>
        <div className="hero-proof">
          <Icon name="shield" size={15} />
          <span>Payout flow tested against the Daraja sandbox · Synthetic data · Open source</span>
        </div>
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
                <span>Claim UR-02481</span>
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
      <SectionHeading label="02 / Grace’s claim" title="Six steps. No folder.">
        Grace’s father, Josephat Kamau Mwangi, left {money(estateTotal)} on his phone. Follow how
        his savings reach his family.
      </SectionHeading>
      <div className="journey-grid">
        <div className="journey-visual">
          <div className="device journey-device">
            <div className="device-screen">
              <StatusBar />
              <BabaCard progress={[0, 0, 0, 1, 2, 2][active]} />
              <div className="journey-preview" key={current.id}>
                <div className="preview-icon">
                  <Icon name={current.icon} size={23} />
                </div>
                <small>
                  Step {active + 1} of {journey.length}
                </small>
                <h3>{current.preview}</h3>
                <ul>
                  {current.options.map((option, i) => (
                    <li key={option}>
                      {option}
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
                <div className="kicker">{item.name}</div>
                <h3>{item.title}</h3>
                <p>{item.copy}</p>
                <Link className="text-link" to={`/app/${item.id}`}>
                  Try this step <Icon name="chevron" size={16} />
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
  return (
    <section className="section wrap section-split" id="family">
      <SectionHeading label="03 / The family register" title="Families are not one person.">
        A claim belongs to everyone it affects. The family can see who is included, what they’ll
        receive and what’s kept safe for a child.
      </SectionHeading>
      <div className="panel register">
        <div className="panel-heading">
          <div>
            <h3>Family register</h3>
            <small>Josephat Kamau Mwangi</small>
          </div>
          <span className="amount">{money(estateTotal)}</span>
        </div>
        <div className="share-bar" aria-hidden="true">
          {shares.map(({ name, amount }) => (
            <i key={name} style={{ flexGrow: amount }} />
          ))}
        </div>
        <ul>
          {shares.map(({ name, role, amount }, i) => (
            <li key={name}>
              <span className={`share-avatar share-${i}`}>
                {i === 3 ? <Icon name="lock" size={15} /> : name[0]}
              </span>
              <div>
                <strong>{name}</strong>
                <small>{role}</small>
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
  const checks = [
    ["Record matches Josephat", "Face matches Grace’s ID", "No other claim is open"],
    ["Face already used", "SIM changed 20 hours ago", "Open claim exists"],
  ];
  return (
    <section className="section wrap" id="safety">
      <SectionHeading label="04 / Claim safety" title="Fraud stops here.">
        The same checks that keep families safe stop a stranger before any money moves.
      </SectionHeading>
      <div className="two-up">
        {checks.map((items, col) => (
          <article key={col} className={`panel fraud-card ${col ? "fraud-warning" : ""}`}>
            <div className="panel-heading">
              <div className="fraud-person">
                {col ? (
                  <span className="share-avatar">
                    <Icon name="face" />
                  </span>
                ) : (
                  <img src={asset("grace")} alt="" />
                )}
                <div>
                  <h3>{col ? "A stranger’s claim" : "Grace’s claim"}</h3>
                  <small>{col ? "Unverified claimant" : "Daughter of Josephat"}</small>
                </div>
              </div>
              {col ? (
                <span className="stamp">Blocked</span>
              ) : (
                <Tag>
                  <Icon name="check" size={14} /> Verified
                </Tag>
              )}
            </div>
            <ul className="checks">
              {items.map((item) => (
                <li key={item}>
                  <Icon name={col ? "x" : "check"} size={17} />
                  {item}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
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
    <section className="section wrap">
      <SectionHeading label="05 / The payout rail" title="Behind the screen.">
        Every decision leaves a signed record. A payout isn’t marked paid until its status is
        confirmed.
      </SectionHeading>
      <div className="audit-grid" ref={ref}>
        <div className={`panel audit ${started ? "audit-started" : ""}`}>
          <div className="panel-heading">
            <div>
              <h3>Signed audit log</h3>
              <small>Claim UR-02481 · Sample events</small>
            </div>
            <Icon name="activity" />
          </div>
          <ul>
            {audit.map(([time, text, hash], i) => (
              <li key={hash} style={{ animationDelay: `${i * 260}ms` }}>
                <time>{time}</time>
                <span>{text}</span>
                <small title={`Sample signature ${hash}`}>{hash}</small>
              </li>
            ))}
          </ul>
        </div>
        <div className="panel payout-timeline">
          <div className="panel-heading">
            <h3>Payout timeline</h3>
            <Tag variant="good">Paid</Tag>
          </div>
          <Timeline items={payoutSteps} times={["09:47", "09:48", "09:48", "09:49", "09:49"]} />
        </div>
      </div>
    </section>
  );
}

function StaffPreview() {
  return (
    <section className="section wrap">
      <SectionHeading label="06 / Human review" title="Two people, always.">
        One person prepares the decision. Another checks it. Nobody can release a payout on their
        own.
      </SectionHeading>
      <div className="panel staff-preview">
        <div className="staff-top">
          <Brand small />
          <span>Staff console / Risk and review</span>
          <Tag>Demo workspace</Tag>
        </div>
        <div className="staff-grid">
          <div className="staff-queue">
            <h3>Risk queue</h3>
            <div className="queue-row selected">
              <strong>Grace Mwangi</strong>
              <small>UR-02481 · Ready for review</small>
            </div>
            <div className="queue-row">
              <strong>Unverified claimant</strong>
              <small className="warning-text">UR-02483 · Blocked</small>
            </div>
          </div>
          <div className="staff-match">
            <h3>Identity comparison</h3>
            <div className="match-photos">
              <figure>
                <img src={asset("grace")} alt="Grace’s sample ID portrait" />
                <figcaption>National ID</figcaption>
              </figure>
              <figure>
                <img src={asset("grace")} alt="Grace’s sample selfie" />
                <figcaption>Live selfie</figcaption>
              </figure>
            </div>
            <Tag variant="good">
              <Icon name="check" size={14} /> 97% match
            </Tag>
          </div>
          <div className="staff-approvals">
            <h3>Separate approvals</h3>
            <Timeline
              items={["Maker · Amina O.", "Checker · David K."]}
              times={["09:44", "09:46"]}
            />
            <Link className="text-link" to="/app/staff-queue">
              Explore staff review <Icon name="chevron" size={16} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function AnyPhone() {
  const [menu, setMenu] = useState(0);
  return (
    <section className="section wrap section-split any-phone">
      <SectionHeading label="07 / Access" title="Works on any phone.">
        No smartphone or data bundle required. A basic phone can check a claim over USSD or receive
        a free SMS.
      </SectionHeading>
      <div className="panel access-panel">
        <div className="feature-phone">
          <div className="feature-speaker" aria-hidden="true" />
          <div className="feature-screen">
            <strong>Urithi</strong>
            {menu === 0 ? (
              <div className="ussd-options">
                <button onClick={() => setMenu(1)}>1. Check claim</button>
                <button onClick={() => setMenu(2)}>2. Get help</button>
              </div>
            ) : (
              <div className="ussd-options">
                <p>
                  {menu === 1
                    ? "UR-02481: Payout confirmed."
                    : "Ask for help by replying to your family notice."}
                </p>
                <button onClick={() => setMenu(0)}>0. Back</button>
              </div>
            )}
          </div>
          <div className="feature-keys" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        </div>
        <div className="sms-card">
          <Tag>
            <Icon name="message" size={14} /> Free SMS
          </Tag>
          <p>
            Hi Wanjiru. Grace has started a claim for Josephat’s savings. If anything looks wrong,
            you can ask us to pause the claim.
          </p>
          <Link className="text-link" to="/app/objection">
            View the family notice <Icon name="chevron" size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}

export default function Site() {
  return (
    <div className="site" id="top">
      <SiteHeader />
      <main>
        <Hero />
        <section className="problem" aria-labelledby="problem-title">
          <div className="wrap">
            <div className="kicker">01 / The cost of waiting</div>
            <h2 className="amount amount-accent" id="problem-title">
              KSh 3.2 billion
            </h2>
            <p>M-PESA funds surrendered as unclaimed assets, as at November 2024 (UFAA).</p>
            <div className="problem-friction">
              <span>3 trips to a shop</span>
              <span>2 days off work</span>
              <span>School fees due Monday</span>
            </div>
          </div>
        </section>
        <Journey />
        <Register />
        <Fraud />
        <Behind />
        <StaffPreview />
        <AnyPhone />
        <section className="section wrap">
          <SectionHeading label="08 / Reliability" title="Built like a bank.">
            Illustrative quality metrics for the concept prototype.
          </SectionHeading>
          <div className="stats">
            {[
              ["1.2M", "Scenarios tested"],
              ["0", "Double payments"],
              ["100%", "Decisions signed"],
            ].map(([number, label]) => (
              <div key={label}>
                <strong>{number}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="closing" aria-label="A Swahili proverb">
          <div className="wrap">
            <Brand small />
            <blockquote lang="sw">Urithi wa baba ni amani ya familia.</blockquote>
            <p>A father’s inheritance is the peace of the family.</p>
            <Link className="button button-primary" to="/app">
              Open the live prototype
            </Link>
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="wrap">
          <a href="#top" aria-label="Back to top">
            <Brand small />
          </a>
          <p>
            Independent concept prototype by Sandeep Madhavarapu. Not affiliated with Safaricom. All
            data synthetic.
          </p>
          <a className="back-top" href="engine.html">
            Full engine demo
          </a>
          <a className="back-top" href="https://github.com/SandeepMadhavarapu/urithi">
            Source code
          </a>
          <a className="back-top" href="#top">
            Back to top
          </a>
        </div>
      </footer>
    </div>
  );
}
