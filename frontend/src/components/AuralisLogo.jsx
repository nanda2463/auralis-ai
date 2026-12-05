const AuralisLogo = ({ className = 'w-10 h-10' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`${className} drop-shadow-[0_0_16px_rgba(139,92,246,0.65)]`}
  >
    <defs>
      <linearGradient id="auralisLeft" x1="12" y1="54" x2="34" y2="10" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#22d3ee" />
        <stop offset="55%" stopColor="#6366f1" />
        <stop offset="100%" stopColor="#a855f7" />
      </linearGradient>
      <linearGradient id="auralisRight" x1="32" y1="8" x2="54" y2="54" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#c084fc" />
        <stop offset="55%" stopColor="#e879f9" />
        <stop offset="100%" stopColor="#38bdf8" />
      </linearGradient>
      <linearGradient id="auralisCore" x1="22" y1="34" x2="42" y2="46" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#67e8f9" />
        <stop offset="100%" stopColor="#c084fc" />
      </linearGradient>
    </defs>

    {/* Left Prism Wing */}
    <path
      d="M32 6L10 54H22.5L32 31.5V6Z"
      fill="url(#auralisLeft)"
    />
    {/* Right Prism Wing */}
    <path
      d="M32 6L54 54H41.5L32 31.5V6Z"
      fill="url(#auralisRight)"
    />
    {/* Glowing Inner Chevron / Neural Bridge */}
    <path
      d="M23.5 41L32 29L40.5 41L32 37.5L23.5 41Z"
      fill="url(#auralisCore)"
    />
    {/* Subtle Crisp Edge Highlight */}
    <path
      d="M32 6L10 54M32 6L54 54"
      stroke="rgba(255,255,255,0.35)"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
  </svg>
);

export default AuralisLogo;
