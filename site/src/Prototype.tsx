import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useParams } from "react-router";
import {
  asset,
  BabaCard,
  Brand,
  estateTotal,
  Icon,
  money,
  Payout,
  shares,
  StatusBar,
  Tag,
  Timeline,
} from "./urithi";

const screens = [
  [
    "welcome",
    "Welcome",
    0,
    "We’re sorry for your loss.",
    "We’ll help you claim a loved one’s mobile-money balance. You can take this one step at a time.",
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
    "An estimate is enough. This service is for balances up to KSh 30,000.",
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
    "Compare a sample national ID and live selfie. No camera or real ID is needed in this demo.",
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
    "We’ll send a free SMS so relatives can speak up before any money moves.",
    "Send demo notices",
  ],
  [
    "submitted",
    "Submitted",
    3,
    "Your claim is in.",
    "You don’t need to visit a shop. Save the reference so you can check back when you’re ready.",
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
    "Wanjiru received a free SMS about Grace’s claim. She can raise a concern and ask Urithi to pause it.",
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
    "View confirmed payout",
  ],
  ["payout", "Payout confirmed", 4, "", "", "See the impact"],
  [
    "impact",
    "Impact dashboard",
    4,
    "What Baba’s savings made possible.",
    "The family received his savings, with Peter’s share protected for school fees.",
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
          {option}
          {value === option && <Icon name="check" size={17} />}
        </label>
      ))}
    </fieldset>
  );
}

function DemoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="demo-row">
      <span>{label}</span>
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
  const [choice, setChoice] = useState("");
  const [declared, setDeclared] = useState(false);
  const { blocked, signed } = claim;
  const [id, label, progress, title, intro, action] = screens[index];
  const payoutHeld = blocked && (id === "payout" || id === "impact");
  const advance = payoutHeld ? "staff-review" : (screens[index + 1]?.[0] ?? "welcome");
  const nextLabel = payoutHeld ? "Return to staff review" : action;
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
          <Link
            to={index > 0 ? `/app/${screens[index - 1][0]}` : "/"}
            aria-label={index > 0 ? "Previous screen" : "Back to product site"}
          >
            <Icon name="back" />
          </Link>
          <Brand small />
          <span>
            {index + 1} / {screens.length}
          </span>
        </div>
        <BabaCard
          progress={blocked ? Math.min(progress, 3) : progress}
          accent={bodyAccent ? "none" : progress > 0 ? "progress" : "estate"}
        />
      </div>
      <div className="app-body">
        {id === "welcome" && (
          <img className="app-scene" src={asset("grace")} alt="Grace at home in Nairobi" />
        )}
        {payoutHeld ? (
          <>
            <div className="app-label">Claim on hold</div>
            <h1 tabIndex={-1} ref={heading}>
              This payout is paused.
            </h1>
            <p className="app-intro">
              A relative raised a concern. Staff must resolve it before either reviewer can approve
              the claim.
            </p>
          </>
        ) : id === "payout" ? (
          <>
            <h1 className="sr-only" tabIndex={-1} ref={heading}>
              Payout confirmed
            </h1>
            <Payout />
          </>
        ) : (
          <>
            <div className="app-label">{label}</div>
            <h1 tabIndex={-1} ref={heading}>
              {title}
            </h1>
            <p className="app-intro">{intro}</p>
          </>
        )}
        {needsChoice && (
          <Choices
            label={title}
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
              <Icon name="check" size={14} /> Record verified
            </Tag>
            <DemoRow label="Full name">Josephat Kamau Mwangi</DemoRow>
            <DemoRow label="County">Kiambu</DemoRow>
          </div>
        )}
        {id === "verify" && (
          <div className="verify-demo">
            <div className="face-ring">
              <img src={asset("grace")} alt="Sample selfie of Grace" />
            </div>
            <div>
              <strong>Sample face capture</strong>
              <small>Camera off · Demo only</small>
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
              I confirm that the details I gave are true and that I have listed the family members
              who should be included.
            </span>
          </label>
        )}
        {id === "family-notice" && (
          <div className="demo-card">
            <DemoRow label="Wanjiru">Free SMS</DemoRow>
            <DemoRow label="Daniel">Free SMS</DemoRow>
            <DemoRow label="Peter">
              <Icon name="lock" size={14} /> Protected share
            </DemoRow>
          </div>
        )}
        {id === "submitted" && (
          <div className="demo-card">
            <Tag>
              <Icon name="check" size={14} /> Claim received
            </Tag>
            <DemoRow label="Claim reference">UR-02481</DemoRow>
            <DemoRow label="Next step">Family response window</DemoRow>
          </div>
        )}
        {id === "tracker" && (
          <div className="demo-card">
            {blocked && <Tag variant="warning">Paused for family review</Tag>}
            <Timeline
              items={[
                "Record and ID checked",
                "Family notified",
                "Staff review",
                "Payout confirmed",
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
                <Tag variant="warning">Claim paused</Tag>
                <p>
                  We’ve recorded the concern in this demo. In the live service, staff would resolve
                  it before any payout.
                </p>
              </div>
            ) : (
              <>
                <p>
                  <strong>Claim UR-02481</strong>
                  <br />
                  Josephat Kamau Mwangi
                </p>
                <button
                  className="button button-outline"
                  onClick={() => setClaim({ blocked: true, signed: 0 })}
                >
                  Raise a demo concern
                </button>
              </>
            )}
          </div>
        )}
        {id === "staff-queue" && (
          <div className="demo-card">
            <Link className="queue-row selected" to="/app/staff-review">
              <strong>Grace Mwangi</strong>
              <small className={blocked ? "warning-text" : undefined}>
                {blocked ? "UR-02481 · Family concern raised" : "UR-02481 · Ready for review"}
              </small>
            </Link>
            <div className="queue-row">
              <strong>Unverified claimant</strong>
              <small className="warning-text">UR-02483 · Blocked</small>
            </div>
          </div>
        )}
        {id === "staff-review" && (
          <>
            {blocked && (
              <div className="demo-card objection-card review-hold">
                <Tag variant="warning">Family concern</Tag>
                <p>
                  In this demo, staff can mark the concern resolved after speaking with Wanjiru.
                  That clears the hold, but does not approve the payout.
                </p>
                <button
                  className="button button-outline"
                  onClick={() => setClaim({ blocked: false, signed: 0 })}
                >
                  Resolve demo concern
                </button>
              </div>
            )}
            <div className="demo-card">
              <div className="match-photos">
                <figure>
                  <img src={asset("grace")} alt="Grace’s sample ID photo" />
                  <figcaption>National ID</figcaption>
                </figure>
                <figure>
                  <img src={asset("grace")} alt="Grace’s sample selfie" />
                  <figcaption>Live selfie</figcaption>
                </figure>
              </div>
              <Tag variant="good">
                <Icon name="check" size={14} /> 97% demo match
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
                <Tag variant="warning">Claim paused</Tag>
                <Link className="text-link" to="/app/staff-review">
                  Return to staff review <Icon name="chevron" size={16} />
                </Link>
              </div>
            ) : signed < 2 ? (
              <button
                className="button button-outline"
                onClick={() => setClaim({ blocked: false, signed: signed + 1 })}
              >
                {signed === 0 ? "Sign as demo maker" : "Sign as demo checker"}
              </button>
            ) : (
              <div role="status">
                <Tag>Both decisions signed</Tag>
              </div>
            )}
          </div>
        )}
        {id === "impact" && !payoutHeld && (
          <div className="demo-card">
            <DemoRow label="Estate total">
              <span className="amount amount-accent">{money(estateTotal)}</span>
            </DemoRow>
            {shares.map(({ name, amount }) => (
              <DemoRow key={name} label={name === "Peter" ? "Protected for Peter" : name}>
                <span className="amount">{money(amount)}</span>
              </DemoRow>
            ))}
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
        <span>Synthetic data · No money moves</span>
      </div>
    </div>
  );
}

export default function Prototype() {
  const { screen } = useParams();
  const [claim, setClaim] = useState<CaseState>({ blocked: false, signed: 0 });
  const index = screens.findIndex(([id]) => id === screen);
  if (index === -1) return <Navigate to="/app/welcome" replace />;
  return (
    <div className="prototype-page">
      <header className="site-header prototype-header">
        <div className="wrap nav">
          <Link to="/" aria-label="Urithi home">
            <Brand />
          </Link>
          <Link className="button button-outline nav-cta" to="/">
            <Icon name="back" size={16} /> Product site
          </Link>
        </div>
      </header>
      <main className="wrap app-layout">
        <aside className="app-aside">
          <div className="kicker">Urithi / Live prototype</div>
          <h2>Light passed on safely.</h2>
          <p>
            Walk through Grace’s claim, from the first family notice to the money set aside for
            Peter.
          </p>
          <figure>
            <img src={asset("tea")} alt="Morning light over a Kenyan tea farm" />
            <figcaption>A story about what families carry forward.</figcaption>
          </figure>
        </aside>
        <Screen key={screen} index={index} claim={claim} setClaim={setClaim} />
        <details open className="screen-index">
          <summary>Prototype screens</summary>
          <nav aria-label="Prototype screens">
            {screens.map(([id, title], i) => (
              <Link key={id} to={`/app/${id}`} aria-current={id === screen ? "step" : undefined}>
                <span>{String(i + 1).padStart(2, "0")}</span>
                {title}
              </Link>
            ))}
          </nav>
        </details>
      </main>
    </div>
  );
}
