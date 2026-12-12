const flamePaths = {
  steady:
    "M45 12c.5 11 11 18 13.5 27.5C60 46 57.4 51.5 53.8 55.5H42.2C37.5 52 35.7 47 37.5 41 40.2 32 49 25 45 12Z",
  living:
    "M55 12C44 18 38 27 40 35c1 4-3 8-3 13 0 3.6 1.8 6.5 4.4 9h12.9c3-3.2 4.7-7.1 4.7-11.2 0-8.3-8.9-12.4-9.6-20-.4-4.7 2-9.2 5.6-13.8Z",
  wind: "M41 13c10 6 17 14 16 22-.4 4.5 3 7 3 12.5 0 4.5-3.2 8.5-6.5 10.5l-6 1.8-6-1.8C38 55 36 52 36 47.5c0-9 9-13 10-20.5 1-5.5-1.2-9-5-14Z",
} as const;

export type FlameVariant = keyof typeof flamePaths;
export const finalFlame: FlameVariant = "living";

function Cradle({ flame = finalFlame }: { flame?: FlameVariant }) {
  return (
    <g transform="translate(0 -6)">
      <path d="M15 24h7.5a3 3 0 0 1 3 3v26a22.5 22.5 0 0 0 45 0V27a3 3 0 0 1 3-3H81a3 3 0 0 1 3 3v26a36 36 0 0 1-72 0V27a3 3 0 0 1 3-3Z" />
      <path d={flamePaths[flame]} />
    </g>
  );
}

export function VerifiedSeal() {
  return (
    <svg aria-hidden="true" width="28" height="28" viewBox="0 0 96 96" fill="currentColor">
      <circle cx="48" cy="48" r="43" fill="none" stroke="currentColor" strokeWidth="4" />
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d="m48 9 3.5 4.5L48 18l-3.5-4.5Z" transform={`rotate(${i * 30} 48 48)`} />
      ))}
      <g transform="translate(24 22) scale(.5)">
        <Cradle />
      </g>
    </svg>
  );
}

export default function LogoMark({
  flame = finalFlame,
  format = "mark",
  size = 96,
}: {
  flame?: FlameVariant;
  format?: "mark" | "app-icon" | "favicon";
  size?: number;
}) {
  const appIcon = format === "app-icon";
  const favicon = format === "favicon";
  const dimension = appIcon ? 1024 : favicon ? 16 : size;
  return (
    <svg
      aria-hidden="true"
      xmlns="http://www.w3.org/2000/svg"
      width={dimension}
      height={dimension}
      viewBox={appIcon ? "0 0 1024 1024" : "0 0 96 96"}
      fill="currentColor"
    >
      {appIcon && <rect width="1024" height="1024" rx="228" fill="#0E0C0A" />}
      {favicon && <rect width="96" height="96" rx="16" fill="#0E0C0A" />}
      <g transform={appIcon ? "translate(92 92) scale(8.75)" : undefined}>
        <Cradle flame={flame} />
      </g>
    </svg>
  );
}
