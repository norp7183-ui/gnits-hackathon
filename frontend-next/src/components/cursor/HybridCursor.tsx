"use client";

import { useEffect, useRef, useState } from "react";
import { DRONE_BY_ID } from "@/lib/drones/droneCatalog";
import { cursorState } from "@/lib/three/cursorState";
import { useAuroraStore } from "@/store/useAuroraStore";

export function HybridCursor() {
  const outerAnchorRef = useRef<HTMLDivElement>(null);
  const innerAnchorRef = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);

  const hoveredDroneId = useAuroraStore((s) => s.hoveredDroneId);
  const hoveredControl = useAuroraStore((s) => s.hoveredControl);
  const reducedMotion = useAuroraStore((s) => s.reducedMotion);

  const isReticle = hoveredDroneId !== null || hoveredControl;

  useEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (coarse) {
      cursorState.isTouch = true;
      setEnabled(false);
      return;
    }

    cursorState.isTouch = false;
    setEnabled(true);
    document.documentElement.classList.add("aurora-custom-cursor");

    let curX = window.innerWidth / 2;
    let curY = window.innerHeight / 2;
    let rafId = 0;

    const tick = () => {
      const targetX = cursorState.clientX;
      const targetY = cursorState.clientY;
      const factor = reducedMotion ? 1 : 0.28;

      curX += (targetX - curX) * factor;
      curY += (targetY - curY) * factor;

      if (outerAnchorRef.current) {
        outerAnchorRef.current.style.transform = `translate3d(${curX}px, ${curY}px, 0)`;
        outerAnchorRef.current.style.opacity = cursorState.active ? "1" : "0";
      }
      if (innerAnchorRef.current) {
        innerAnchorRef.current.style.transform = `translate3d(${targetX}px, ${targetY}px, 0)`;
        innerAnchorRef.current.style.opacity = cursorState.active ? "1" : "0";
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.documentElement.classList.remove("aurora-custom-cursor");
    };
  }, [reducedMotion]);

  if (!enabled) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
      aria-hidden="true"
    >
      {/* Smooth-lagged precision ring / targeting reticle anchored at exact (0,0) */}
      <div
        ref={outerAnchorRef}
        className="fixed top-0 left-0 h-0 w-0 opacity-0 transition-opacity duration-150"
      >
        <div
          className="absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2 transition-[width,height] duration-200"
          style={{
            width: isReticle ? 38 : 20,
            height: isReticle ? 38 : 20,
          }}
        >
          {isReticle ? (
            <div className="relative h-full w-full">
              <span
                className={`absolute top-0 left-0 h-2.5 w-2.5 border-t border-l ${
                  hoveredDroneId
                    ? "border-[var(--aurora-accent-blue)]"
                    : "border-white/55"
                }`}
              />
              <span
                className={`absolute top-0 right-0 h-2.5 w-2.5 border-t border-r ${
                  hoveredDroneId
                    ? "border-[var(--aurora-accent-blue)]"
                    : "border-white/55"
                }`}
              />
              <span
                className={`absolute bottom-0 left-0 h-2.5 w-2.5 border-b border-l ${
                  hoveredDroneId
                    ? "border-[var(--aurora-accent-blue)]"
                    : "border-white/55"
                }`}
              />
              <span
                className={`absolute right-0 bottom-0 h-2.5 w-2.5 border-r border-b ${
                  hoveredDroneId
                    ? "border-[var(--aurora-accent-blue)]"
                    : "border-white/55"
                }`}
              />
              {hoveredDroneId && (
                <span className="aurora-mono absolute -bottom-5 left-1/2 -translate-x-1/2 text-[10px] whitespace-nowrap text-[var(--aurora-text-primary)]">
                  {DRONE_BY_ID[hoveredDroneId].code}
                </span>
              )}
            </div>
          ) : (
            <div className="h-full w-full rounded-full border border-white/25" />
          )}
        </div>
      </div>

      {/* Instant tracking core dot anchored at exact (0,0) */}
      <div
        ref={innerAnchorRef}
        className="fixed top-0 left-0 h-0 w-0 opacity-0 transition-opacity duration-150"
      >
        <div
          className="absolute top-0 left-0 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-150"
          style={{
            backgroundColor: hoveredDroneId ? "#3894ff" : "#f2f3f5",
          }}
        />
      </div>
    </div>
  );
}
