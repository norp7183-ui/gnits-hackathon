"use client";

interface AuroraWordmarkProps {
  visible: boolean;
  exiting: boolean;
  reducedMotion: boolean;
}

/**
 * Monumental architectural vector wordmark for GUARDIAN.
 * Constructed from precision rectilinear geometry and layered behind the
 * transparent WebGL swarm stage so hovering UAVs cross cleanly in front of
 * the display composition.
 */
export function AuroraWordmark({
  visible,
  exiting,
  reducedMotion,
}: AuroraWordmarkProps) {
  const gPath =
    "M 20 0 H 88 L 100 12 V 28 H 84 V 16 H 24 L 16 24 V 96 L 24 104 H 84 V 68 H 52 V 54 H 100 V 108 L 88 120 H 20 L 0 100 V 20 Z";
  const uPath =
    "M 0 0 H 16 V 96 L 24 104 H 76 L 84 96 V 0 H 100 V 100 L 80 120 H 20 L 0 100 Z";
  const aPath =
    "M 42 0 H 62 L 104 120 H 87 L 76 86 H 28 L 17 120 H 0 Z M 33 72 H 71 L 52 16 Z";
  const rPath =
    "M 0 0 H 82 L 100 18 V 52 L 82 68 H 72 L 100 120 H 82 L 55 68 H 16 V 120 H 0 Z M 16 14 V 54 H 76 L 84 46 V 22 L 76 14 Z";
  const dPath =
    "M 0 0 H 78 L 100 22 V 98 L 78 120 H 0 Z M 16 15 V 105 H 72 L 84 93 V 27 L 72 15 Z";
  const iPath = "M 16 0 H 32 V 120 H 16 Z";
  const nPath =
    "M 0 0 H 18 L 84 94 V 0 H 100 V 120 H 82 L 16 26 V 120 H 0 Z";

  return (
    <div
      aria-hidden={!visible || exiting}
      className={`pointer-events-none absolute inset-0 z-[1] flex items-center justify-center px-5 pb-12 sm:px-10 md:pb-16 ${
        reducedMotion
          ? "transition-opacity duration-150 ease-out"
          : exiting
            ? "transition-all duration-[520ms] ease-[cubic-bezier(0.4,0,0.2,1)]"
            : "transition-all duration-[900ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
      } ${
        visible && !exiting
          ? "translate-y-0 scale-100 opacity-100"
          : exiting
            ? "-translate-y-2 scale-[1.03] opacity-0"
            : "translate-y-3 scale-[0.985] opacity-0"
      }`}
    >
      <div className="relative flex w-full max-w-[1260px] flex-col items-center">
        {/* Restrained near-black optical depth transition behind monumental lettering */}
        <div
          className="pointer-events-none absolute inset-x-[-8%] inset-y-[-50%] opacity-80"
          style={{
            background:
              "radial-gradient(ellipse 64% 52% at 50% 48%, rgba(16, 30, 54, 0.14) 0%, rgba(7, 11, 20, 0.05) 44%, rgba(3, 4, 8, 0) 74%)",
          }}
        />

        <h1 className="sr-only">GUARDIAN</h1>

        <svg
          role="presentation"
          viewBox="0 0 1440 206"
          className="relative h-auto w-full select-none overflow-visible"
          fill="none"
        >
          <defs>
            <linearGradient
              id="guardianWordmarkFill"
              x1="0%"
              y1="0%"
              x2="0%"
              y2="100%"
            >
              <stop offset="0%" stopColor="#f2f5fa" stopOpacity="0.9" />
              <stop offset="56%" stopColor="#bcc8da" stopOpacity="0.68" />
              <stop offset="100%" stopColor="#72839d" stopOpacity="0.4" />
            </linearGradient>

            <linearGradient
              id="guardianWordmarkRim"
              x1="0%"
              y1="0%"
              x2="0%"
              y2="100%"
            >
              <stop offset="0%" stopColor="#d8e6fa" stopOpacity="0.52" />
              <stop offset="65%" stopColor="#3894ff" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#284872" stopOpacity="0.08" />
            </linearGradient>
          </defs>

          <g
            transform="translate(0, 34)"
            fill="url(#guardianWordmarkFill)"
            fillRule="evenodd"
            stroke="url(#guardianWordmarkRim)"
            strokeWidth="0.85"
            strokeLinejoin="miter"
          >
            {/* G */}
            <path d={gPath} transform="translate(118, 0)" />
            {/* U */}
            <path d={uPath} transform="translate(282, 0)" />
            {/* A */}
            <path d={aPath} transform="translate(446, 0)" />
            {/* R */}
            <path d={rPath} transform="translate(614, 0)" />
            {/* D */}
            <path d={dPath} transform="translate(778, 0)" />
            {/* I */}
            <path d={iPath} transform="translate(942, 0)" />
            {/* A */}
            <path d={aPath} transform="translate(1054, 0)" />
            {/* N */}
            <path d={nPath} transform="translate(1222, 0)" />
          </g>

          {/* Subtle architectural centerline index mark */}
          <line
            x1="676"
            y1="194"
            x2="764"
            y2="194"
            stroke="#3894ff"
            strokeOpacity="0.36"
            strokeWidth="1"
          />
        </svg>

        <p className="aurora-mono mt-2 text-center text-[9px] tracking-[0.18em] text-[var(--aurora-text-muted)] uppercase sm:text-[11px] sm:tracking-[0.28em]">
          GUARDIAN GIS · PLAN. COORDINATE. UNDERSTAND.
        </p>
      </div>
    </div>
  );
}
