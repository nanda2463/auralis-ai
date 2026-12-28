import { useId } from 'react';

const AuralisLogo = ({ className = 'w-10 h-10', showWordmark = false, subtitle = '' }) => {
  const id = useId();
  const symbol = (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} shrink-0 drop-shadow-[0_0_14px_rgba(34,211,238,0.48)]`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={id + '-sphere'} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#bae6fd" />
          <stop offset="35%" stopColor="#22d3ee" />
          <stop offset="75%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#071538" />
        </radialGradient>
        <linearGradient id={id + '-arc'} x1="8" y1="50" x2="56" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="50%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#bae6fd" />
        </linearGradient>
        <linearGradient id={id + '-aperture'} x1="20" y1="44" x2="44" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67e8f9" />
          <stop offset="100%" stopColor="#ffffff" />
        </linearGradient>
      </defs>

      {/* Outer orbital horizon arc */}
      <path
        d="M11 41C8.5 29 15 15.5 27.5 11.5C39.5 7.7 52 13.5 56 24.5"
        stroke={`url(#${id}-arc)`}
        strokeWidth="2.8"
        strokeLinecap="round"
        opacity="0.9"
      />
      <path
        d="M53 23C55.5 35 49 48.5 36.5 52.5C24.5 56.3 12 50.5 8 39.5"
        stroke={`url(#${id}-arc)`}
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.45"
      />

      {/* Luminous volumetric core sphere */}
      <circle cx="32" cy="32" r="18.5" fill={`url(#${id}-sphere)`} />
      <circle cx="32" cy="32" r="18.5" stroke="#bae6fd" strokeOpacity="0.45" strokeWidth="1.2" />

      {/* Precision A-aperture / neural focal node */}
      <path
        d="M32 21L23.5 40.5H28.2L32 31.2L35.8 40.5H40.5L32 21Z"
        fill={`url(#${id}-aperture)`}
        fillOpacity="0.95"
      />
      <circle cx="32" cy="36.5" r="2.2" fill="#22d3ee" />
    </svg>
  );

  if (!showWordmark) {
    return symbol;
  }

  return (
    <div className="inline-flex items-center space-x-3">
      {symbol}
      <div className="flex flex-col leading-none">
        <span className="text-base sm:text-lg font-extrabold tracking-tight bg-gradient-to-r from-white via-sky-100 to-cyan-300 bg-clip-text text-transparent">
          Auralis AI
        </span>
        {subtitle && (
          <span className="text-[9px] font-mono uppercase tracking-widest text-cyan-400/80 mt-0.5 hidden sm:block">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
};

export default AuralisLogo;
