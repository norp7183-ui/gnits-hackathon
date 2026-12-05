"use client";

import type { DroneId } from "@/lib/drones/droneCatalog";

interface UavPlanformSvgProps {
  droneId: DroneId;
  active?: boolean;
  className?: string;
}

/**
 * Lightweight top-down geometric UAV planform identifier aligned with `droneGeometry.ts`.
 * Avoids spinning up a second WebGL context while giving each fleet unit visual identity.
 */
export function UavPlanformSvg({
  droneId,
  active = false,
  className = "h-12 w-12",
}: UavPlanformSvgProps) {
  const accent = active ? "#3894ff" : "#8b919d";
  const hullStroke = active ? "#e6e8ec" : "#6c727e";
  const armStroke = active ? "#9ba1ad" : "#444954";
  const rotorStroke = active
    ? "rgba(255, 255, 255, 0.34)"
    : "rgba(255, 255, 255, 0.14)";
  const ledColor = active ? "#3894ff" : "#787e8a";

  return (
    <svg
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* 4 Diagonal Composite Arms */}
      <line x1="48" y1="48" x2="20" y2="20" stroke={armStroke} strokeWidth="2.2" />
      <line x1="48" y1="48" x2="76" y2="20" stroke={armStroke} strokeWidth="2.2" />
      <line x1="48" y1="48" x2="20" y2="76" stroke={armStroke} strokeWidth="2.2" />
      <line x1="48" y1="48" x2="76" y2="76" stroke={armStroke} strokeWidth="2.2" />

      {/* 4 Counter-Rotating Rotor Sweeps & Motor Hubs */}
      {[
        [20, 20],
        [76, 20],
        [20, 76],
        [76, 76],
      ].map(([cx, cy], idx) => (
        <g key={idx}>
          <circle
            cx={cx}
            cy={cy}
            r="14"
            stroke={rotorStroke}
            strokeWidth="1"
            strokeDasharray={active ? "none" : "3 3"}
          />
          <circle
            cx={cx}
            cy={cy}
            r="3.2"
            fill="#101216"
            stroke={hullStroke}
            strokeWidth="1.2"
          />
          <circle cx={cx} cy={cy} r="1.1" fill={ledColor} />
        </g>
      ))}

      {/* Central Chamfered Airframe Body */}
      <polygon
        points="48,25 57,36 57,62 52,69 44,69 39,62 39,36"
        fill="#0c0d11"
        stroke={hullStroke}
        strokeWidth="1.35"
      />

      {/* Dorsal Telemetry Slit */}
      <line x1="44" y1="38" x2="52" y2="38" stroke={accent} strokeWidth="1.8" />

      {/* Role-Specific Hardware Callouts Matching 3D Model Geometry */}
      {(droneId === "COMMAND" || droneId === "INTEL") && (
        <>
          <line x1="45" y1="67" x2="42" y2="79" stroke={hullStroke} strokeWidth="1.2" />
          <line x1="51" y1="67" x2="54" y2="79" stroke={hullStroke} strokeWidth="1.2" />
        </>
      )}

      {droneId === "VISION" && (
        <circle cx="48" cy="27" r="4" fill="#13161d" stroke={hullStroke} strokeWidth="1.3" />
      )}

      {droneId === "ATLAS" && (
        <rect
          x="44"
          y="46"
          width="8"
          height="10"
          stroke={hullStroke}
          strokeWidth="1.1"
          fill="none"
        />
      )}

      {droneId === "FLEET" && (
        <path d="M 43 49 H 53 M 48 44 V 54" stroke={hullStroke} strokeWidth="1.2" />
      )}
    </svg>
  );
}
