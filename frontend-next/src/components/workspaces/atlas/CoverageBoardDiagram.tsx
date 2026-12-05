"use client";

import type { CoverageRegionView } from "@/lib/api/types";

interface CoverageBoardDiagramProps {
  regions: CoverageRegionView[];
  selectedRegionId?: string | null;
  onSelectRegion?: (regionId: string) => void;
  compact?: boolean;
  label: string;
}

/**
 * Renders `[SIM]` fictional coverage board regions strictly in backend diagram
 * space `x in [0..4], y in [0..3]` (y inverted vertically for diagram clarity).
 */
export function CoverageBoardDiagram({
  regions,
  selectedRegionId = null,
  onSelectRegion,
  compact = false,
  label,
}: CoverageBoardDiagramProps) {
  const scaleX = 90;
  const scaleY = 70;
  const padX = 20;
  const padY = 18;
  const boardHeight = 3 * scaleY;
  const viewWidth = 4 * scaleX + padX * 2;
  const viewHeight = boardHeight + padY * 2;

  const toSvgCoords = ([x, y]: [number, number]): [number, number] => [
    padX + x * scaleX,
    padY + (boardHeight - y * scaleY),
  ];

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${viewWidth} ${viewHeight}`}
      className={`w-full border border-white/[0.08] bg-[#04060a] ${
        compact ? "h-32" : "h-48 sm:h-56"
      }`}
    >
      {/* Diagram reference grid (0..4 x 0..3 fictional diagram units) */}
      {[0, 1, 2, 3, 4].map((x) => {
        const [sx] = toSvgCoords([x, 0]);
        return (
          <line
            key={`gx-${x}`}
            x1={sx}
            y1={padY}
            x2={sx}
            y2={padY + boardHeight}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="1"
          />
        );
      })}
      {[0, 1, 2, 3].map((y) => {
        const [, sy] = toSvgCoords([0, y]);
        return (
          <line
            key={`gy-${y}`}
            x1={padX}
            y1={sy}
            x2={padX + 4 * scaleX}
            y2={sy}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="1"
          />
        );
      })}

      {regions.map((region) => {
        const svgPts = region.vertices.map(toSvgCoords);
        const pointsAttr = svgPts.map(([x, y]) => `${x},${y}`).join(" ");
        const cx =
          svgPts.reduce((acc, [x]) => acc + x, 0) / Math.max(1, svgPts.length);
        const cy =
          svgPts.reduce((acc, [, y]) => acc + y, 0) / Math.max(1, svgPts.length);

        const isSelected = selectedRegionId === region.region_id;
        const hasUav = Boolean(region.association);
        const fill = region.visited
          ? "rgba(255,255,255,0.16)"
          : hasUav
            ? "rgba(56,148,255,0.14)"
            : "rgba(255,255,255,0.04)";
        const stroke = isSelected
          ? "#e6f0ff"
          : hasUav
            ? "rgba(56,148,255,0.75)"
            : "rgba(255,255,255,0.28)";

        return (
          <g
            key={region.region_id}
            onClick={() => onSelectRegion?.(region.region_id)}
            className={onSelectRegion ? "cursor-pointer" : undefined}
          >
            <polygon
              points={pointsAttr}
              fill={fill}
              stroke={stroke}
              strokeWidth={isSelected ? 2 : 1.25}
            />
            <text
              x={cx}
              y={cy - (hasUav && !compact ? 5 : 0)}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#e6ebf5"
              fontSize={compact ? 11 : 12}
              fontFamily="monospace"
            >
              {region.region_id}
            </text>
            {!compact && (hasUav || region.visited) && (
              <text
                x={cx}
                y={cy + 11}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="rgba(210,220,235,0.8)"
                fontSize={9}
                fontFamily="monospace"
              >
                {region.visited
                  ? "VISITED"
                  : region.association?.source === "scenario"
                    ? "SCENARIO"
                    : "ASSIGNED"}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
