"use client";

import { useEffect, useMemo } from "react";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import type { QualityTier } from "@/store/useAuroraStore";

interface PlatformStageProps {
  qualityTier: QualityTier;
}

function seededNoise(i: number, mult: number): number {
  const x = Math.sin(i * mult + 17.31) * 43758.5453;
  return Math.abs(x - Math.floor(x));
}

function createOperationsDeckMaps(): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  alphaMap: THREE.CanvasTexture;
} {
  const size = 512;

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext("2d");

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext("2d");

  if (cctx && rctx) {
    // Deep matte graphite base
    cctx.fillStyle = "#080b10";
    cctx.fillRect(0, 0, size, size);

    // Matte composite surface roughness (~0.66 base)
    rctx.fillStyle = "#a8a8a8";
    rctx.fillRect(0, 0, size, size);

    // Subtle brushed graphite micro-grain (deterministic, restrained contrast)
    for (let i = 0; i < 1400; i++) {
      const px = seededNoise(i, 12.9898) * size;
      const py = seededNoise(i, 78.233) * size;
      const alpha = 0.015 + (i % 4) * 0.003;
      cctx.fillStyle =
        i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
      cctx.fillRect(px, py, 12, 1.25);

      rctx.fillStyle =
        i % 2 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.025)";
      rctx.fillRect(px, py, 14, 1.5);
    }

    // Restrained architectural 2x2 graphite panel divisions per tile repeat
    const step = size / 2;
    cctx.strokeStyle = "#121722";
    cctx.lineWidth = 1.75;
    rctx.strokeStyle = "#cfcfcf";
    rctx.lineWidth = 2.5;

    for (let k = 0; k <= size; k += step) {
      cctx.beginPath();
      cctx.moveTo(k, 0);
      cctx.lineTo(k, size);
      cctx.stroke();

      cctx.beginPath();
      cctx.moveTo(0, k);
      cctx.lineTo(size, k);
      cctx.stroke();

      rctx.beginPath();
      rctx.moveTo(k, 0);
      rctx.lineTo(k, size);
      rctx.stroke();

      rctx.beginPath();
      rctx.moveTo(0, k);
      rctx.lineTo(size, k);
      rctx.stroke();
    }

    // Faint inset structural hairline border inside each tile panel
    cctx.strokeStyle = "rgba(130, 160, 200, 0.045)";
    cctx.lineWidth = 1;
    for (let gx = 0; gx < size; gx += step) {
      for (let gy = 0; gy < size; gy += step) {
        cctx.strokeRect(gx + 10, gy + 10, step - 20, step - 20);
      }
    }
  }

  // Smooth radial edge fade so the deck dissolves invisibly into #030408 void with zero horizon seam
  const alphaCanvas = document.createElement("canvas");
  alphaCanvas.width = 256;
  alphaCanvas.height = 256;
  const actx = alphaCanvas.getContext("2d");
  if (actx) {
    actx.fillStyle = "#000000";
    actx.fillRect(0, 0, 256, 256);
    const grad = actx.createRadialGradient(128, 128, 12, 128, 128, 126);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.32, "#e8e8e8");
    grad.addColorStop(0.58, "#787878");
    grad.addColorStop(0.82, "#1c1c1c");
    grad.addColorStop(1, "#000000");
    actx.fillStyle = grad;
    actx.fillRect(0, 0, 256, 256);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(11, 11);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(11, 11);

  const alphaMap = new THREE.CanvasTexture(alphaCanvas);

  return { colorMap, roughnessMap, alphaMap };
}

/**
 * Grounded matte-graphite aerospace operations platform fused seamlessly with
 * the particle atmosphere. Contains zero walls, stanchions, volumetric cones,
 * or hard horizon edges.
 */
export function PlatformStage({ qualityTier }: PlatformStageProps) {
  const deckMaps = useMemo(() => createOperationsDeckMaps(), []);

  useEffect(() => {
    return () => {
      deckMaps.colorMap.dispose();
      deckMaps.roughnessMap.dispose();
      deckMaps.alphaMap.dispose();
    };
  }, [deckMaps]);

  const receiveShadows = qualityTier !== "low";

  return (
    <>
      {/* Subtle deep-space distance falloff starting well past swarm & platform core */}
      <fog attach="fog" args={["#030408", 15, 38]} />

      {/* Baked One-Shot Aerospace Rim IBL for UAV Bevel Separation & Graphite Deck Micro-Catch */}
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={1.55}
          color="#c8dcff"
          scale={[16, 3.8, 1]}
          position={[0, 7.5, 1.5]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.35}
          color="#4d9aff"
          scale={[11, 3, 1]}
          position={[-7.5, 2.4, -5.0]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={0.9}
          color="#6f96cc"
          scale={[10, 3, 1]}
          position={[7.5, 1.8, -3.5]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={0.28}
          color="#132138"
          scale={[18, 12, 1]}
          position={[0, -5, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>

      {/* Matte Graphite Aerospace Operations Surface Feathering Seamlessly Into Void */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -2.35, 0.8]}
        receiveShadow={receiveShadows}
      >
        <planeGeometry args={[38, 38]} />
        <meshStandardMaterial
          map={deckMaps.colorMap}
          roughnessMap={deckMaps.roughnessMap}
          alphaMap={deckMaps.alphaMap}
          transparent
          metalness={0.28}
          roughness={0.68}
          envMapIntensity={0.52}
        />
      </mesh>
    </>
  );
}
