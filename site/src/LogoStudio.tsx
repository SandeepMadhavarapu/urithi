import { useState, type MouseEvent } from "react";
import { Link } from "react-router";
import LogoMark, { finalFlame, type FlameVariant } from "./LogoMark";
import { Brand, Icon } from "./urithi";
import { LanguageToggle, useLanguage } from "./language";
import "./logo-studio.css";

const palette = ["Brass", "Ivory"] as const;
const variants: { flame: FlameVariant; label: string; description: string }[] = [
  { flame: "steady", label: "Steady flame", description: "A slight left lean with a flat base." },
  {
    flame: "living",
    label: "Living flame",
    description: "An S-curve rises to a gently leaning tip.",
  },
  {
    flame: "wind",
    label: "Wind-bent flame",
    description: "A deeper lean with a softly pointed base.",
  },
];

function saveAppIcon(event: MouseEvent<HTMLButtonElement>) {
  const preview = event.currentTarget.querySelector("svg");
  if (!preview) return;
  const svg = preview.cloneNode(true) as SVGSVGElement;
  svg.removeAttribute("aria-hidden");
  svg.setAttribute("color", getComputedStyle(preview).color);
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "urithi-app-icon-1024.svg";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function LogoStudio() {
  const { t } = useLanguage();
  const [tone, setTone] = useState<(typeof palette)[number]>("Brass");

  return (
    <div className="logo-studio" data-tone={tone.toLowerCase()}>
      <header className="site-header">
        <div className="wrap nav">
          <Link to="/" aria-label={t("Urithi home")}>
            <Brand />
          </Link>
          <div className="nav-actions">
            <Link className="text-link logo-back" to="/">
              <Icon name="back" size={16} /> {t("Back to Urithi")}
            </Link>
            <LanguageToggle />
          </div>
        </div>
      </header>
      <main className="wrap">
        <section className="studio-intro" aria-labelledby="studio-title">
          <div className="studio-story">
            <div className="kicker">{t("Urithi / Final identity")}</div>
            <h1 id="studio-title">
              {t("Light passed")}
              <br />
              {t("on safely.")}
            </h1>
            <p>
              {t(
                "Urithi means inheritance in Swahili. A slender candle flame sits inside a lighter U, with enough space for the two shapes to stay distinct at small sizes.",
              )}
            </p>
          </div>
          <a
            className="studio-feature"
            href="#final-monogram"
            aria-label={t("See the final U-monogram")}
          >
            <span className="feature-code">{t("Final mark")}</span>
            <span className="feature-mark">
              <LogoMark size={182} />
            </span>
            <span className="feature-caption">
              {t("The U-monogram")} <Icon name="chevron" size={16} />
            </span>
          </a>
        </section>
        <section className="studio-comparison" aria-labelledby="direction-title">
          <header className="studio-toolbar">
            <div>
              <h2 id="direction-title">{t("Three flame studies")}</h2>
              <p>{t("Same U, three flame silhouettes. Compare them down to 16 px.")}</p>
            </div>
            <div className="studio-palette" role="group" aria-label={t("Mark colour")}>
              {palette.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-pressed={tone === color}
                  onClick={() => setTone(color)}
                >
                  <span className={`swatch swatch-${color.toLowerCase()}`} aria-hidden="true" />
                  {t(color)}
                </button>
              ))}
            </div>
          </header>
          <ol className="studio-grid" aria-label={t("Flame variations")}>
            {variants.map(({ flame, label, description }) => (
              <li
                id={flame === finalFlame ? "final-monogram" : undefined}
                className={`studio-card${flame === finalFlame ? " studio-final" : ""}`}
                key={flame}
              >
                <div className="studio-art">
                  {flame === finalFlame && <span className="studio-badge">{t("Final mark")}</span>}
                  <LogoMark flame={flame} size={132} />
                </div>
                <div className="studio-card-copy">
                  <h3>{t(label)}</h3>
                  <p>{t(description)}</p>
                </div>
                <div className="studio-specimens">
                  <figure>
                    <div className="studio-lockup">
                      <LogoMark flame={flame} size={32} />
                      Urithi
                    </div>
                    <figcaption>{t("Wordmark")}</figcaption>
                  </figure>
                  <figure>
                    {flame !== finalFlame ? (
                      <div className="studio-app-icon">
                        <LogoMark flame={flame} format="app-icon" />
                      </div>
                    ) : (
                      <button
                        className="studio-app-icon"
                        type="button"
                        onClick={saveAppIcon}
                        aria-label={t("Download final Urithi app icon as a 1024 px SVG")}
                      >
                        <LogoMark flame={flame} format="app-icon" />
                      </button>
                    )}
                    <figcaption>{t("App icon · 1024 px")}</figcaption>
                  </figure>
                  <figure>
                    <div className="studio-favicon">
                      <LogoMark flame={flame} format="favicon" />
                    </div>
                    <figcaption>{t("Favicon · 16 px")}</figcaption>
                  </figure>
                </div>
              </li>
            ))}
          </ol>
          <p className="studio-note">
            {t("Select the final app icon to download the 1024 × 1024 SVG in the current colour.")}
          </p>
        </section>
      </main>
      <footer className="site-footer">
        <div className="wrap">
          <Link to="/" aria-label={t("Urithi home")}>
            <Brand small />
          </Link>
          <p>{t("Light passed on safely.")}</p>
          <a className="back-top" href="#root">
            {t("Back to top")}
          </a>
        </div>
      </footer>
    </div>
  );
}
