"use client";

import React, {
  Component,
  type ErrorInfo,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Canvas } from "@react-three/fiber";
import { AdaptiveDpr, PerformanceMonitor } from "@react-three/drei";
import { useAuroraStore } from "@/store/useAuroraStore";
import { SwarmRig } from "./SwarmRig";
import { WebGLFallback } from "./WebGLFallback";

interface ErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class CanvasErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("AURORA WebGL stage error:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export function WebGLStageScaffold() {
  const webgl = useAuroraStore((s) => s.webgl);
  const webglContextLost = useAuroraStore((s) => s.webglContextLost);
  const qualityTier = useAuroraStore((s) => s.qualityTier);
  const swarmPhase = useAuroraStore((s) => s.swarmPhase);
  const setWebGLContextLost = useAuroraStore((s) => s.setWebGLContextLost);
  const setQualityTier = useAuroraStore((s) => s.setQualityTier);
  const selectDrone = useAuroraStore((s) => s.selectDrone);

  const [isCoarsePointer, setIsCoarsePointer] = useState(false);
  const cleanupListenersRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setIsCoarsePointer(window.matchMedia("(pointer: coarse)").matches);
    return () => {
      cleanupListenersRef.current?.();
      cleanupListenersRef.current = null;
    };
  }, []);

  const handleCreated = useCallback(
    ({ gl }: { gl: { domElement: HTMLCanvasElement } }) => {
      cleanupListenersRef.current?.();
      const dom = gl.domElement;

      const onLost = (event: Event) => {
        event.preventDefault();
        setWebGLContextLost(true);
      };
      const onRestored = () => {
        setWebGLContextLost(false);
      };

      dom.addEventListener("webglcontextlost", onLost, false);
      dom.addEventListener("webglcontextrestored", onRestored, false);

      cleanupListenersRef.current = () => {
        dom.removeEventListener("webglcontextlost", onLost, false);
        dom.removeEventListener("webglcontextrestored", onRestored, false);
      };
    },
    [setWebGLContextLost]
  );

  if (!webgl.checked) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[var(--aurora-bg-void)]">
        <span className="text-xs font-medium text-[var(--aurora-text-muted)]">
          Initializing optics...
        </span>
      </div>
    );
  }

  if (!webgl.supported || webglContextLost) {
    return <WebGLFallback capability={webgl} contextLost={webglContextLost} />;
  }

  const dprRange: [number, number] =
    qualityTier === "low"
      ? [1, 1]
      : isCoarsePointer
        ? [1, 1.25]
        : [1, 1.5];

  return (
    <CanvasErrorBoundary
      fallback={<WebGLFallback capability={webgl} contextLost={false} />}
    >
      <Canvas
        shadows
        dpr={dprRange}
        camera={{ position: [0, 1.9, 12.2], fov: 40, near: 0.1, far: 80 }}
        gl={{
          antialias: qualityTier !== "low",
          alpha: true,
          powerPreference: "high-performance",
        }}
        onCreated={handleCreated}
        onPointerMissed={() => {
          if (swarmPhase === "active") {
            selectDrone(null);
          }
        }}
      >
        <PerformanceMonitor
          onDecline={() =>
            setQualityTier(qualityTier === "high" ? "balanced" : "low")
          }
          onIncline={() =>
            setQualityTier(qualityTier === "low" ? "balanced" : "high")
          }
        />
        <AdaptiveDpr pixelated />
        <SwarmRig />
      </Canvas>
    </CanvasErrorBoundary>
  );
}
