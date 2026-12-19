/** AKP, Urithi's guide. Illustrated portrait: messy top bun, gold hoops, striped cable-knit sweater. */
export function AkpAvatar({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label="AKP"
      className={className}
    >
      <defs>
        <clipPath id="akp-circle">
          <circle cx="60" cy="60" r="60" />
        </clipPath>
        <pattern id="akp-stripes" width="120" height="16" patternUnits="userSpaceOnUse">
          <rect width="120" height="8" fill="#efe6d6" />
          <rect y="8" width="120" height="8" fill="#b98a5c" />
        </pattern>
      </defs>
      <g clipPath="url(#akp-circle)">
        <rect width="120" height="120" fill="#261f15" />
        <circle cx="96" cy="22" r="30" fill="#b8925a" opacity=".18" />
        <g transform="translate(5 11) scale(.92)">

        {/* Sweater */}
        <path d="M14 120c2-20 14-31 30-35l16-3 16 3c16 4 28 15 30 35Z" fill="url(#akp-stripes)" />
        <path d="M14 120c2-20 14-31 30-35l16-3 16 3c16 4 28 15 30 35Z" fill="none" stroke="#8f6a45" strokeOpacity=".35" />
        {/* cable knit hints */}
        <path d="M40 92c3 4 3 8 0 12m0 0c-3 4-3 8 0 12M80 92c-3 4-3 8 0 12m0 0c3 4 3 8 0 12" fill="none" stroke="#8f6a45" strokeOpacity=".45" strokeWidth="1.6" />
        {/* ribbed caramel collar */}
        <path d="M45 85c4 6 9 9 15 9s11-3 15-9l-4-3c-3 4-7 6-11 6s-8-2-11-6Z" fill="#b07f4f" />

        {/* Neck */}
        <path d="M52 70h16v14c-2 4-5 6-8 6s-6-2-8-6Z" fill="#7a4b2e" />
        {/* thin gold necklace */}
        <path d="M52 80c3 4 5 6 8 6s5-2 8-6" fill="none" stroke="#e2bf7a" strokeWidth="1" />

        {/* Hair behind face */}
        <path d="M33 52c-3-17 9-31 27-31s30 14 27 31c-1 7-4 13-7 16l-3-15c-6-4-12-6-17-6s-11 2-17 6l-3 15c-3-3-6-9-7-16Z" fill="#141010" />

        {/* Face */}
        <ellipse cx="60" cy="56" rx="18" ry="21" fill="#8a5636" />
        {/* ears + gold hoops */}
        <ellipse cx="42" cy="58" rx="3" ry="4.5" fill="#7d4c2f" />
        <ellipse cx="78" cy="58" rx="3" ry="4.5" fill="#7d4c2f" />
        <circle cx="41.5" cy="65" r="3.2" fill="none" stroke="#e2bf7a" strokeWidth="1.6" />
        <circle cx="78.5" cy="65" r="3.2" fill="none" stroke="#e2bf7a" strokeWidth="1.6" />

        {/* Front hair: soft side part with loose strands */}
        <path d="M41 50c2-13 11-20 21-20 9 0 16 6 18 16-6-6-13-8-20-7-7 1-13 5-19 11Z" fill="#141010" />
        <path d="M43 47c-2 5-2 10-1 14M77 45c2 5 2 9 1 14" stroke="#141010" strokeWidth="2" fill="none" strokeLinecap="round" />

        {/* Messy top bun with flyaways */}
        <circle cx="61" cy="20" r="12" fill="#141010" />
        <circle cx="52" cy="17" r="7" fill="#141010" />
        <circle cx="70" cy="16" r="7.5" fill="#141010" />
        <circle cx="62" cy="10" r="6" fill="#141010" />
        <path d="M57 15c3-3 7-2 8 1" stroke="#2c2420" strokeWidth="1.2" fill="none" strokeLinecap="round" />
        <path d="M50 12c-6-6-11-4-12 1M70 10c4-6 10-6 12-2M61 9c-1-5 1-8 4-9M57 10c-3-4-3-7-1-9" stroke="#141010" strokeWidth="1.6" fill="none" strokeLinecap="round" />

        {/* Brows */}
        <path d="M47.5 49c2.5-2 5.5-2.3 8-1M64.5 48c2.5-1.3 5.5-1 8 1" stroke="#1a1210" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        {/* Eyes: dark, slightly lined */}
        <ellipse cx="52" cy="55" rx="3.4" ry="2.6" fill="#fff8ee" />
        <ellipse cx="68" cy="55" rx="3.4" ry="2.6" fill="#fff8ee" />
        <circle cx="52.4" cy="55.2" r="2.1" fill="#24160f" />
        <circle cx="68.4" cy="55.2" r="2.1" fill="#24160f" />
        <circle cx="53.1" cy="54.5" r=".6" fill="#fff" />
        <circle cx="69.1" cy="54.5" r=".6" fill="#fff" />
        <path d="M48.3 54.4c2-2.4 5.6-2.6 7.6-.4M64.3 54c2-2.2 5.6-2 7.6.4" stroke="#1a1210" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        {/* Nose */}
        <path d="M59 58c-.6 3-1.6 5-2.4 6.3 1.6.9 4.2.9 5.8 0" stroke="#5f3721" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        {/* Knowing half-smile */}
        <path d="M54 69.2c3.6 1.6 8.2 1.6 12.2-.8" stroke="#4a2618" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <path d="M66.2 68.4l1.3-1.1" stroke="#4a2618" strokeWidth="1.5" strokeLinecap="round" />
        {/* warm cheeks */}
        <ellipse cx="48" cy="63" rx="3.4" ry="2" fill="#b8665a" opacity=".22" />
        <ellipse cx="72" cy="63" rx="3.4" ry="2" fill="#b8665a" opacity=".22" />
        </g>
      </g>
      <circle cx="60" cy="60" r="59" fill="none" stroke="#b8925a" strokeWidth="2" />
    </svg>
  );
}
