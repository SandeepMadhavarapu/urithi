import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router";
import { LanguageToggle, useLanguage } from "./language";
import { estateTotal, payoutToGrace, protectedAmount, sampleClaim, shares } from "./sample-claim";
import { asset, BabaCard, Brand, Icon, money, Payout, StatusBar, Tag, Timeline } from "./urithi";

const screens = [
  [
    "welcome",
    "Welcome",
    0,
    "We’re sorry for your loss.",
    "Try a sample claim for a loved one’s mobile-money balance. You can take it one step at a time.",
    "Start a claim",
  ],
  [
    "relationship",
    "Relationship",
    0,
    "How were you related to Baba?",
    "Tell us how you were related to Josephat.",
    "Continue",
  ],
  [
    "balance",
    "Balance range",
    0,
    "About how much was on his phone?",
    "An estimate is enough. The prototype is for balances up to KSh 30,000.",
    "Continue",
  ],
  [
    "death-record",
    "Death record check",
    0,
    "Find the death record.",
    "The demo uses a sample record. You don’t need to enter your own details.",
    "Check sample record",
  ],
  [
    "record-match",
    "Record match",
    1,
    "We found a match.",
    "The sample record matches Josephat’s full name and county.",
    "Continue",
  ],
  [
    "verify",
    "ID and live selfie",
    1,
    "Verify your identity.",
    "Compare sample ID and selfie photos. The demo does not use your camera or a real ID.",
    "Use sample ID and selfie",
  ],
  [
    "promise",
    "Promise",
    2,
    "Make a promise to the family.",
    "Take a moment to read your declaration before you continue.",
    "Confirm and continue",
  ],
  [
    "family-notice",
    "Family notice",
    2,
    "Let the family know.",
    "In the demo, a sample SMS shows how relatives could speak up before any payout. No actual messages are sent.",
    "Send demo notices",
  ],
  [
    "submitted",
    "Submitted",
    3,
    "Sample claim submitted.",
    "Use the sample reference to follow this claim. No real claim was filed.",
    "Track the claim",
  ],
  [
    "tracker",
    "Claim tracker",
    3,
    "Follow the claim.",
    "Here’s what’s happened so far. The family has time to respond before staff review the claim.",
    "View the relative’s notice",
  ],
  [
    "objection",
    "Relative’s SMS objection",
    3,
    "Does this look right?",
    "This sample SMS tells Wanjiru about Grace’s claim. She can ask for the simulated claim to be paused.",
    "Continue to staff demo",
  ],
  [
    "staff-queue",
    "Staff queue",
    3,
    "Risk and review",
    "Demo staff workspace. Choose Grace’s case to review the evidence.",
    "Review Grace’s claim",
  ],
  [
    "staff-review",
    "Staff case review",
    3,
    "Check the evidence.",
    "Compare the sample ID and selfie before making a decision.",
    "Open approvals",
  ],
  [
    "approvals",
    "Two-person approval",
    3,
    "Two people, always.",
    "In this simulation, Amina prepares the decision and David independently checks it.",
    "View sample payout",
  ],
  ["payout", "Sample payout confirmed", 4, "", "", "See the impact"],
  [
    "impact",
    "Impact dashboard",
    4,
    "What Baba’s savings made possible.",
    "In this example, Grace receives the combined adult shares. Peter’s share is protected for school fees.",
    "Restart the demo",
  ],
] as const;

function Choices({
  options,
  value,
  onChange,
  label,
}: {
  options: string[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const { t } = useLanguage();
  return (
    <fieldset className="choices">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label key={option} className={value === option ? "chosen" : ""}>
          <input
            type="radio"
            name="claim-option"
            checked={value === option}
            onChange={() => onChange(option)}
          />
          {t(option)}
          {value === option && <Icon name="check" size={17} />}
        </label>
      ))}
    </fieldset>
  );
}

function DemoRow({ label, children }: { label: string; children: ReactNode }) {
  const { t } = useLanguage();
  return (
    <div className="demo-row">
      <span>{t(label)}</span>
      <strong>{children}</strong>
    </div>
  );
}

type CaseState = { blocked: boolean; signed: number };

function Screen({
  index,
  claim,
  setClaim,
}: {
  index: number;
  claim: CaseState;
  setClaim: (next: CaseState) => void;
}) {
  const { t } = useLanguage();
  const [choice, setChoice] = useState("");
  const [declared, setDeclared] = useState(false);
  const { blocked, signed } = claim;
  const [id, label, progress, title, intro, action] = screens[index];
  const payoutHeld = blocked && (id === "payout" || id === "impact");
  const advance = payoutHeld ? "staff-review" : (screens[index + 1]?.[0] ?? "welcome");
  const nextLabel = t(payoutHeld ? "Return to staff review" : action);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (heading.current) heading.current.focus({ preventScroll: true });
  }, []);

  const needsChoice = id === "balance" || id === "relationship";
  const disabled =
    (needsChoice && !choice) ||
    (id === "promise" && !declared) ||
    (id === "approvals" && (signed < 2 || blocked));
  const bodyAccent =
    id === "verify" ||
    id === "tracker" ||
    id === "staff-review" ||
    (id === "approvals" && signed > 0) ||
    ((id === "payout" || id === "impact") && !payoutHeld);
  return (
    <div className="app-frame">
      <div className="app-chrome">
        <StatusBar />
        <div className="app-top">
          <div className="app-top-back">
            <Link
              to={index > 0 ? `/app/${screens[index - 1][0]}` : "/"}
              aria-label={t(index > 0 ? "Previous screen" : "Back to product site")}
            >
              <Icon name="back" />
            </Link>
            <span>
              {index + 1} / {screens.length}
            </span>
          </div>
          <Brand small />
          <LanguageToggle />
        </div>
        <BabaCard
          progress={blocked ? Math.min(progress, 3) : progress}
          accent={bodyAccent ? "none" : progress > 0 ? "progress" : "estate"}
        />
      </div>
      <div className="app-body">
        {id === "welcome" && (
          <img className="app-scene" src={asset("grace")} alt={t("Grace at home in Nairobi")} />
        )}
        {payoutHeld ? (
          <>
            <div className="app-label">{t("Claim on hold")}</div>
            <h1 tabIndex={-1} ref={heading}>
              {t("This payout is paused.")}
            </h1>
            <p className="app-intro">
              {t(
                "A relative raised a concern. Staff must resolve it before either reviewer can approve the claim.",
              )}
            </p>
          </>
        ) : id === "payout" ? (
          <>
            <h1 className="sr-only" tabIndex={-1} ref={heading}>
              {t("Sample payout confirmed")}
            </h1>
            <Payout />
          </>
        ) : (
          <>
            <div className="app-label">{t(label)}</div>
            <h1 tabIndex={-1} ref={heading}>
              {t(title)}
            </h1>
            <p className="app-intro">{t(intro)}</p>
          </>
        )}
        {needsChoice && (
          <Choices
            label={t(title)}
            value={choice}
            onChange={setChoice}
            options={
              id === "relationship"
                ? ["Child", "Spouse", "Other relative"]
                : ["Under KSh 5,000", "KSh 5,000 to KSh 20,000", "KSh 20,001 to KSh 30,000"]
            }
          />
        )}
        {id === "death-record" && (
          <div className="demo-card">
            <DemoRow label="Record number">DRC-02481</DemoRow>
            <DemoRow label="County">Kiambu</DemoRow>
          </div>
        )}
        {id === "record-match" && (
          <div className="demo-card">
            <Tag>
              <Icon name="check" size={14} /> {t("Record verified")}
            </Tag>
            <DemoRow label="Full name">{sampleClaim.deceased}</DemoRow>
            <DemoRow label="County">Kiambu</DemoRow>
          </div>
        )}
        {id === "verify" && (
          <div className="verify-demo">
            <div className="face-ring">
              <img src={asset("grace")} alt={t("Sample selfie of Grace")} />
            </div>
            <div>
              <strong>{t("Sample face capture")}</strong>
              <small>{t("Camera off · Demo only")}</small>
            </div>
          </div>
        )}
        {id === "promise" && (
          <label className="declaration">
            <input
              type="checkbox"
              checked={declared}
              onChange={(e) => setDeclared(e.target.checked)}
            />
            <span>
              {t(
                "I confirm that the details I gave are true and that I have listed the family members who should be included.",
              )}
            </span>
          </label>
        )}
        {id === "family-notice" && (
          <div className="demo-card">
            <DemoRow label="Wanjiru">{t("Free SMS")}</DemoRow>
            <DemoRow label="Daniel">{t("Free SMS")}</DemoRow>
            <DemoRow label="Protected for Peter">
              <Icon name="lock" size={14} />{" "}
              <span className="amount">{money(protectedAmount)}</span>
            </DemoRow>
          </div>
        )}
        {id === "submitted" && (
          <div className="demo-card">
            <Tag>
              <Icon name="check" size={14} /> {t("Sample claim received")}
            </Tag>
            <DemoRow label="Claim reference">{sampleClaim.reference}</DemoRow>
            <DemoRow label="Next step">{t("Family response window")}</DemoRow>
          </div>
        )}
        {id === "tracker" && (
          <div className="demo-card">
            {blocked && <Tag variant="warning">{t("Paused for family review")}</Tag>}
            <Timeline
              items={[
                "Record and ID checked",
                "Family notified",
                "Staff review",
                "Sample payout confirmed",
              ]}
              active={2}
              highlight
            />
          </div>
        )}
        {id === "objection" && (
          <div className="demo-card objection-card">
            {blocked ? (
              <div role="status">
                <Tag variant="warning">{t("Claim paused")}</Tag>
                <p>
                  {t(
                    "We’ve recorded the concern in this demo. Staff must resolve it before the simulated payout.",
                  )}
                </p>
              </div>
            ) : (
              <>
                <p>
                  <strong>{t("Claim {reference}", sampleClaim)}</strong>
                  <br />
                  {sampleClaim.deceased}
                </p>
                <button
                  className="button button-outline"
                  onClick={() => {
                    heading.current?.focus({ preventScroll: true });
                    setClaim({ blocked: true, signed: 0 });
                  }}
                >
                  {t("Raise a demo concern")}
                </button>
              </>
            )}
          </div>
        )}
        {id === "staff-queue" && (
          <div className="demo-card">
            <Link className="queue-row selected" to="/app/staff-review">
              <strong>{sampleClaim.claimant}</strong>
              <small className={blocked ? "warning-text" : undefined}>
                {t(
                  blocked
                    ? "{reference} · Family concern raised"
                    : "{reference} · Ready for review",
                  sampleClaim,
                )}
              </small>
            </Link>
            <div className="queue-row">
              <strong>{t("Unverified claimant")}</strong>
              <small className="warning-text">{t("UR-02483 · Blocked")}</small>
            </div>
          </div>
        )}
        {id === "staff-review" && (
          <>
            {blocked && (
              <div className="demo-card objection-card review-hold">
                <Tag variant="warning">{t("Family concern")}</Tag>
                <p>
                  {t(
                    "In this demo, staff can mark the concern resolved after speaking with Wanjiru. That clears the hold, but does not approve the payout.",
                  )}
                </p>
                <button
                  className="button button-outline"
                  onClick={() => {
                    heading.current?.focus();
                    setClaim({ blocked: false, signed: 0 });
                  }}
                >
                  {t("Resolve demo concern")}
                </button>
              </div>
            )}
            <div className="demo-card">
              <div className="match-photos">
                <figure>
                  <img src={asset("grace")} alt={t("Grace’s sample ID photo")} />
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
          </>
        )}
        {id === "approvals" && (
          <div className="demo-card approvals-demo">
            <Timeline
              items={["Maker · Amina O.", "Checker · David K."]}
              active={signed}
              highlight
            />
            {blocked ? (
              <div>
                <Tag variant="warning">{t("Claim paused")}</Tag>
                <Link className="text-link" to="/app/staff-review">
                  {t("Return to staff review")} <Icon name="chevron" size={16} />
                </Link>
              </div>
            ) : signed < 2 ? (
              <button
                className="button button-outline"
                onClick={() => {
                  if (signed === 1) heading.current?.focus({ preventScroll: true });
                  setClaim({ blocked: false, signed: signed + 1 });
                }}
              >
                {t(signed === 0 ? "Sign as demo maker" : "Sign as demo checker")}
              </button>
            ) : (
              <div role="status">
                <Tag>{t("Both decisions signed")}</Tag>
              </div>
            )}
          </div>
        )}
        {id === "impact" && !payoutHeld && (
          <div className="demo-card">
            <DemoRow label="Estate total">
              <span className="amount amount-accent">{money(estateTotal)}</span>
            </DemoRow>
            {shares.map(({ name, amount, protected: isProtected }) => (
              <DemoRow key={name} label={isProtected ? "Protected for Peter" : name}>
                <span className="amount">{money(amount)}</span>
              </DemoRow>
            ))}
            <DemoRow label="Combined transfer to Grace">
              <span className="amount">{money(payoutToGrace)}</span>
            </DemoRow>
          </div>
        )}
      </div>
      <div className="app-bottom">
        {disabled ? (
          <button type="button" className="button button-primary" disabled>
            {nextLabel}
          </button>
        ) : (
          <Link
            className="button button-primary"
            to={`/app/${advance}`}
            onClick={
              advance === "welcome" ? () => setClaim({ blocked: false, signed: 0 }) : undefined
            }
          >
            {nextLabel}
          </Link>
        )}
        <span>{t("Synthetic data · No money moves")}</span>
      </div>
    </div>
  );
}

export default function Prototype() {
  const { t } = useLanguage();
  const { screen } = useParams();
  const [claim, setClaim] = useState<CaseState>({ blocked: false, signed: 0 });
  const index = screens.findIndex(([id]) => id === screen);
  if (index === -1) return <Navigate to="/app/welcome" replace />;
  return (
    <div className="prototype-page">
      <header className="site-header prototype-header">
        <div className="wrap nav">
          <Link to="/" aria-label={t("Urithi home")}>
            <Brand />
          </Link>
          <Link className="button button-outline nav-cta" to="/">
            <Icon name="back" size={16} /> {t("Product site")}
          </Link>
        </div>
      </header>
      <main className="wrap app-layout">
        <aside className="app-aside">
          <div className="kicker">{t("Urithi / Concept prototype")}</div>
          <h2>{t("Light passed on safely.")}</h2>
          <p>
            {t(
              "Walk through Grace’s claim, from the first family notice to the money set aside for Peter.",
            )}
          </p>
          <figure>
            <img src={asset("tea")} alt={t("Morning light over a Kenyan tea farm")} />
            <figcaption>{t("A story about what families carry forward.")}</figcaption>
          </figure>
        </aside>
        <Screen key={screen} index={index} claim={claim} setClaim={setClaim} />
        <details open className="screen-index">
          <summary>{t("Prototype screens")}</summary>
          <nav aria-label={t("Prototype screens")}>
            {screens.map(([id, title], i) => (
              <Link key={id} to={`/app/${id}`} aria-current={id === screen ? "step" : undefined}>
                <span>{String(i + 1).padStart(2, "0")}</span>
                {t(title)}
              </Link>
            ))}
          </nav>
        </details>
      </main>
    </div>
  );
}
