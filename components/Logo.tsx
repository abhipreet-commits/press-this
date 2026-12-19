// Press This mark: a physical button inside a targeting ring, with a press notch.
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="21" fill="none" stroke="#17181a" strokeWidth="4" strokeDasharray="22 11" strokeLinecap="round" transform="rotate(-24 24 24)" />
      <circle cx="24" cy="24" r="13" fill="#ffc72c" stroke="#17181a" strokeWidth="4" />
      <circle cx="24" cy="24" r="4.5" fill="#17181a" />
    </svg>
  );
}

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <a className="brand" href={href} aria-label="Press This home">
      <LogoMark />
      <span>Press This</span>
    </a>
  );
}
