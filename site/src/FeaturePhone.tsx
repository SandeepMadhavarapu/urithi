import { useState, type KeyboardEvent } from "react";
import { useLanguage } from "./language";
import { payoutToGrace, protectedAmount, sampleClaim } from "./sample-claim";
import { Icon, money } from "./urithi";

const demoCode = "*000*70#";
const keypad = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"] as const;
type PhoneKey = (typeof keypad)[number] | "send" | "erase" | "end";

const menus = {
  main: {
    title: "Urithi menu",
    options: [
      ["Start a claim", "start"],
      ["Check claim {reference}", "claim"],
      ["Answer a family notice", "notice"],
    ],
  },
  start: {
    title: "Start a claim",
    text: "Request help to begin a claim for a loved one.",
    options: [["Continue with a sample claim", "startResult"]],
  },
  claim: {
    title: "Claim {reference}",
    options: [
      ["Payout status", "paid"],
      ["Protected share", "protected"],
    ],
  },
  notice: {
    title: "Notice for Wanjiru",
    text: "Grace has started a claim for Josephat.",
    options: [
      ["No objection", "accepted"],
      ["Raise a concern", "objected"],
    ],
  },
  startResult: {
    title: "Next steps",
    text: "Have the death record number and your ID ready. This demo did not submit a claim.",
  },
  paid: {
    title: "Payout status",
    text: "{reference}: Sample transfer of {transfer} to Grace.",
  },
  protected: {
    title: "Protected for Peter",
    text: "{protectedAmount} is protected for Peter’s school fees.",
  },
  accepted: {
    title: "No objection recorded",
    text: "Your response was recorded in this demo. No SMS was sent.",
  },
  objected: {
    title: "Concern recorded",
    text: "In this demo, a concern pauses the claim for staff review. No SMS was sent.",
  },
} as const;
const menuValues = {
  ...sampleClaim,
  transfer: money(payoutToGrace),
  protectedAmount: money(protectedAmount),
};

type MenuId = keyof typeof menus;
type PhoneState = {
  path: MenuId[];
  entry: string;
  feedback?: "code" | "option" | "ended";
};
const idle: PhoneState = { path: [], entry: "" };

function pressKey(state: PhoneState, key: PhoneKey): PhoneState {
  if (key === "end") return { ...idle, feedback: "ended" };
  if (key === "erase") return { ...state, entry: state.entry.slice(0, -1), feedback: undefined };
  const current = state.path.at(-1);
  if (!current) {
    const entry =
      key === "send" ? state.entry : (state.feedback === "code" ? "" : state.entry) + key;
    if (entry === demoCode) return { path: ["main"], entry: "" };
    if ((key === "send" && entry) || key === "#" || entry.length > demoCode.length) {
      return { ...state, entry, feedback: "code" };
    }
    return { ...idle, entry };
  }
  if (key === "0") return { path: state.path.slice(0, -1), entry: "" };
  const menu = menus[current];
  if (!("options" in menu)) return state;
  if (key === "send" || key === "#") {
    if (!state.entry) return state;
    const target = menu.options[Number(state.entry) - 1]?.[1];
    return target ? { path: [...state.path, target], entry: "" } : { ...state, feedback: "option" };
  }
  return { ...state, entry: key, feedback: undefined };
}

export default function FeaturePhone() {
  const { t } = useLanguage();
  const [state, setState] = useState(idle);
  const current = state.path.at(-1);
  const menu = current ? menus[current] : undefined;
  const options = menu && "options" in menu ? menu.options : undefined;
  const press = (key: PhoneKey) => setState((previous) => pressKey(previous, key));

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key =
      keypad.find((digit) => digit === event.key) ??
      (event.key === "Escape" ? "end" : event.key === "Backspace" ? "erase" : undefined) ??
      (event.key === "Enter" && event.target === event.currentTarget ? "send" : undefined);
    if (!key) return;
    event.preventDefault();
    press(key);
  }

  return (
    <figure className="feature-demo">
      <div
        className="feature-phone"
        role="group"
        aria-label={t("Feature phone demo")}
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
        <div className="feature-speaker" aria-hidden="true" />
        <div className="feature-screen">
          <div className="feature-screen-bar">
            <strong>Urithi</strong>
            <span>USSD</span>
          </div>
          <div className="ussd-content" role="status" aria-atomic="true">
            {menu ? (
              <>
                <p className="ussd-title">{t(menu.title, menuValues)}</p>
                {"text" in menu && <p>{t(menu.text, menuValues)}</p>}
                {options && (
                  <ol className="ussd-options">
                    {options.map(([label], i) => (
                      <li key={label} data-selected={state.entry === String(i + 1)}>
                        <span>{i + 1}.</span> <span>{t(label, menuValues)}</span>
                      </li>
                    ))}
                  </ol>
                )}
                {state.feedback === "option" && (
                  <p className="ussd-error">{t("Choose a number shown above.")}</p>
                )}
                <p className="ussd-back">{t("0. Back")}</p>
                {options && (
                  <p className="ussd-entry">
                    {t("Reply:")} {state.entry || "—"}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="ussd-title">{t("Dial a demo code")}</p>
                <p className="ussd-dial">{state.entry || <span aria-hidden="true">—</span>}</p>
                {state.feedback === "code" && (
                  <p className="ussd-error">{t("Code not recognized. Try the demo code below.")}</p>
                )}
                {state.feedback === "ended" && <p>{t("Session ended.")}</p>}
              </>
            )}
          </div>
        </div>
        <div className="feature-soft-keys">
          <button type="button" onClick={() => press("send")}>
            {t("Send")}
          </button>
          <button
            type="button"
            onClick={() => press("erase")}
            aria-label={t("Erase last character")}
            title={t("Erase last character")}
          >
            <Icon name="back" size={17} />
          </button>
          <button type="button" onClick={() => press("end")}>
            {t("End")}
          </button>
        </div>
        <div className="feature-keys">
          {keypad.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => press(key)}
              aria-label={
                key === "0" && menu
                  ? t("0. Back")
                  : key === "*"
                    ? t("Star (*)")
                    : key === "#"
                      ? t("Hash (#)")
                      : undefined
              }
            >
              {key}
            </button>
          ))}
        </div>
      </div>
      <figcaption className="feature-demo-note">
        <span>{t("Demo code")}</span> <kbd>{demoCode}</kbd>
        <p>
          {t(
            "Dial on this keypad, then enter a menu number and press Send. This code does not work on a real phone.",
          )}
        </p>
      </figcaption>
    </figure>
  );
}
