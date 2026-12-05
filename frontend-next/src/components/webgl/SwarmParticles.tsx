"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DRONE_DEFINITIONS } from "@/lib/drones/droneCatalog";
import { cursorState } from "@/lib/three/cursorState";
import type { QualityTier } from "@/store/useAuroraStore";
import { getSharedDroneAssets } from "./drones/droneGeometry";

export interface SwarmParticleUniforms {
  assembleProgress: number;
  particleDissolve: number;
  riseY: number;
  pulseWave: number;
}

interface SwarmParticlesProps {
  motionRef: React.MutableRefObject<SwarmParticleUniforms>;
  responsiveScale: number;
  reducedMotion: boolean;
  qualityTier: QualityTier;
  isPortrait: boolean;
}

const PARTICLES_PER_DRONE = 900;

const ASSEMBLY_VERTEX_SHADER = /* glsl */ `
  uniform float uProgress;
  uniform float uDissolve;
  uniform float uTime;
  uniform float uRiseY;
  uniform float uPulse;
  uniform vec2 uPointer;

  attribute vec3 aTarget;
  attribute float aSeed;

  varying float vAlpha;
  varying float vPulse;

  void main() {
    float stagger = clamp((uProgress - aSeed * 0.24) / 0.76, 0.0, 1.0);
    float ease = stagger * stagger * (3.0 - 2.0 * stagger);

    // Laminar curved convergence rather than chaotic scatter
    vec3 targetPos = aTarget + vec3(0.0, uRiseY, 0.0);
    vec3 currentPos = mix(position, targetPos, ease);

    float arc = sin(ease * 3.14159265) * 0.26 * (aSeed - 0.5);
    currentPos.y += arc;
    currentPos.x += cos(uTime * 0.8 + aSeed * 6.283) * 0.045 * (1.0 - ease);

    // Subtle cursor-reactive ripple before lock
    float pointerDist = length(currentPos.xy - uPointer * vec2(4.0, 2.4));
    float pointerLift = exp(-pointerDist * 0.85) * 0.08 * (1.0 - ease);
    currentPos.z += pointerLift;

    vec4 mvPosition = modelViewMatrix * vec4(currentPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float visibility = (1.0 - smoothstep(0.0, 1.0, uDissolve));
    float sizeBase = mix(13.0, 8.5, ease);
    gl_PointSize = (sizeBase / max(1.0, -mvPosition.z)) * visibility;

    vAlpha = visibility * (0.28 + 0.65 * ease + uPulse * 0.35);
    vPulse = uPulse;
  }
`;

const ASSEMBLY_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  varying float vAlpha;
  varying float vPulse;

  void main() {
    if (vAlpha <= 0.01) discard;
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;

    float core = smoothstep(0.5, 0.05, d);
    vec3 baseBlue = vec3(0.18, 0.55, 1.0);
    vec3 coreWhite = vec3(0.75, 0.9, 1.0);
    vec3 color = mix(baseBlue, coreWhite, core * (0.45 + vPulse * 0.45));

    gl_FragColor = vec4(color, core * vAlpha);
  }
`;

const AMBIENT_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uPointer;
  uniform float uPointerActive;
  uniform float uPulse;
  uniform float uReducedMotion;
  uniform float uPixelRatio;

  attribute float aSeed;
  attribute float aSize;
  attribute float aHue;
  attribute float aBaseAlpha;

  varying float vAlpha;
  varying float vHue;

  void main() {
    vec3 pos = position;
    if (uReducedMotion < 0.5) {
      float speed = 0.08 + aSeed * 0.11;
      pos.y += sin(uTime * speed + aSeed * 19.3) * 0.22;
      pos.x += cos(uTime * (speed * 0.82) + aSeed * 13.7) * 0.18;
      pos.z += sin(uTime * (speed * 0.65) + aSeed * 7.9) * 0.11;
    }

    float depthFactor = clamp((pos.z + 15.0) / 18.6, 0.05, 1.0);
    pos.x -= uPointer.x * uPointerActive * (0.08 + depthFactor * 0.26);
    pos.y -= uPointer.y * uPointerActive * (0.06 + depthFactor * 0.16);

    vec2 cursorWorld = uPointer * vec2(5.4, 3.1);
    float dist = length(pos.xy - cursorWorld);
    float react = exp(-dist * 0.78) * uPointerActive * depthFactor;
    pos.xy += normalize(pos.xy - cursorWorld + vec2(0.0001)) * react * 0.14;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float viewDist = max(1.5, -mvPosition.z);
    float rawSize = ((aSize + react * 5.0 + uPulse * 4.0) / viewDist) * uPixelRatio;
    gl_PointSize = clamp(rawSize, 1.0, 4.8 * uPixelRatio);

    float nearFade = smoothstep(2.0, 4.5, viewDist);
    float farFade = 0.28 + 0.72 * smoothstep(-16.0, -3.0, pos.z);
    vAlpha = (aBaseAlpha + react * 0.1 + uPulse * 0.1) * nearFade * farFade;
    vHue = aHue;
  }
`;

const AMBIENT_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  varying float vAlpha;
  varying float vHue;

  void main() {
    if (vAlpha <= 0.005) discard;
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;

    float glow = smoothstep(0.5, 0.06, d);
    vec3 coolWhite = vec3(0.72, 0.82, 0.94);
    vec3 skyBlue = vec3(0.22, 0.54, 0.94);
    vec3 color = mix(coolWhite, skyBlue, vHue);

    gl_FragColor = vec4(color, glow * vAlpha);
  }
`;

function seededRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function SwarmParticles({
  motionRef,
  responsiveScale,
  reducedMotion,
  qualityTier,
  isPortrait,
}: SwarmParticlesProps) {
  const assemblyPointsRef = useRef<THREE.Points>(null);
  const pulseRingMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const pulseRingRef = useRef<THREE.Mesh>(null);

  const ambientCount = useMemo(() => {
    const base =
      qualityTier === "high" ? 420 : qualityTier === "balanced" ? 300 : 180;
    return isPortrait ? Math.round(base * 0.72) : base;
  }, [isPortrait, qualityTier]);

  const { assemblyGeometry, assemblyMaterial } = useMemo(() => {
    const assets = getSharedDroneAssets();
    const total = PARTICLES_PER_DRONE * DRONE_DEFINITIONS.length;

    const starts = new Float32Array(total * 3);
    const targets = new Float32Array(total * 3);
    const seeds = new Float32Array(total);

    const sampledLocal = assets.sampleSurfacePoints(PARTICLES_PER_DRONE);

    let cursor = 0;
    DRONE_DEFINITIONS.forEach((drone, dIdx) => {
      const cx = drone.assembledPos[0] * responsiveScale;
      const cy = drone.assembledPos[1];
      const cz = drone.assembledPos[2];

      for (let i = 0; i < PARTICLES_PER_DRONE; i++) {
        const s1 = seededRandom(dIdx * 1000 + i * 3 + 1);
        const s2 = seededRandom(dIdx * 1000 + i * 3 + 2);
        const s3 = seededRandom(dIdx * 1000 + i * 3 + 3);

        const idx3 = cursor * 3;
        // Scale local drone surface point (DroneUnit uses scale 0.92)
        targets[idx3] = sampledLocal[i * 3] * 0.92 + cx;
        targets[idx3 + 1] = sampledLocal[i * 3 + 1] * 0.92 + cy;
        targets[idx3 + 2] = sampledLocal[i * 3 + 2] * 0.92 + cz;

        // Calm sparse void origin coordinates
        const theta = s1 * Math.PI * 2;
        const radius = 1.8 + s2 * 4.4;
        starts[idx3] = cx + Math.cos(theta) * radius * 0.72;
        starts[idx3 + 1] = cy - 1.65 + (s3 - 0.5) * 2.4;
        starts[idx3 + 2] = cz + Math.sin(theta) * radius * 0.65 - 1.2;

        seeds[cursor] = (i / PARTICLES_PER_DRONE) * 0.6 + s1 * 0.4;
        cursor++;
      }
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(starts, 3));
    geo.setAttribute("aTarget", new THREE.BufferAttribute(targets, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: ASSEMBLY_VERTEX_SHADER,
      fragmentShader: ASSEMBLY_FRAGMENT_SHADER,
      uniforms: {
        uProgress: { value: 0 },
        uDissolve: { value: 0 },
        uTime: { value: 0 },
        uRiseY: { value: -1.1 },
        uPulse: { value: 0 },
        uPointer: { value: new THREE.Vector2(0, 0) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return { assemblyGeometry: geo, assemblyMaterial: mat };
  }, [responsiveScale]);

  const { ambientGeometry, ambientMaterial } = useMemo(() => {
    const positions = new Float32Array(ambientCount * 3);
    const seeds = new Float32Array(ambientCount);
    const sizes = new Float32Array(ambientCount);
    const hues = new Float32Array(ambientCount);
    const baseAlphas = new Float32Array(ambientCount);

    for (let i = 0; i < ambientCount; i++) {
      const r1 = seededRandom(i * 7 + 11);
      const r2 = seededRandom(i * 7 + 23);
      const r3 = seededRandom(i * 7 + 37);
      const r4 = seededRandom(i * 7 + 53);
      const layerPick = i / Math.max(1, ambientCount);

      if (layerPick < 0.54) {
        // Deep upper-void far-field starlight dust
        positions[i * 3] = (r1 - 0.5) * 30;
        positions[i * 3 + 1] = -0.5 + r2 * 8.2;
        positions[i * 3 + 2] = -15.5 + r3 * 9.0;
        sizes[i] = 18.0 + r4 * 7.0;
        hues[i] = 0.12 + r4 * 0.36;
        baseAlphas[i] = 0.11 + r4 * 0.08;
      } else if (layerPick < 0.88) {
        // Mid-void strata hovering above the operations surface
        positions[i * 3] = (r1 - 0.5) * 20;
        positions[i * 3 + 1] = -1.75 + r2 * 6.8;
        positions[i * 3 + 2] = -6.2 + r3 * 6.8;
        sizes[i] = 21.0 + r4 * 8.5;
        hues[i] = 0.38 + r4 * 0.44;
        baseAlphas[i] = 0.12 + r4 * 0.1;
      } else {
        // Sparse near-camera atmospheric motes well above platform plane
        positions[i * 3] = (r1 - 0.5) * 14;
        positions[i * 3 + 1] = -1.45 + r2 * 4.8;
        positions[i * 3 + 2] = 0.6 + r3 * 2.8;
        sizes[i] = 19.0 + r4 * 7.5;
        hues[i] = 0.64 + r4 * 0.36;
        baseAlphas[i] = 0.1 + r4 * 0.1;
      }

      seeds[i] = r1;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute("aHue", new THREE.BufferAttribute(hues, 1));
    geo.setAttribute("aBaseAlpha", new THREE.BufferAttribute(baseAlphas, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: AMBIENT_VERTEX_SHADER,
      fragmentShader: AMBIENT_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPointer: { value: new THREE.Vector2(0, 0) },
        uPointerActive: { value: 0 },
        uPulse: { value: 0 },
        uReducedMotion: { value: 0 },
        uPixelRatio: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return { ambientGeometry: geo, ambientMaterial: mat };
  }, [ambientCount]);

  useEffect(() => {
    return () => {
      assemblyGeometry.dispose();
      assemblyMaterial.dispose();
    };
  }, [assemblyGeometry, assemblyMaterial]);

  useEffect(() => {
    return () => {
      ambientGeometry.dispose();
      ambientMaterial.dispose();
    };
  }, [ambientGeometry, ambientMaterial]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const m = motionRef.current;

    assemblyMaterial.uniforms.uProgress.value = m.assembleProgress;
    assemblyMaterial.uniforms.uDissolve.value = m.particleDissolve;
    assemblyMaterial.uniforms.uTime.value = t;
    assemblyMaterial.uniforms.uRiseY.value = m.riseY;
    assemblyMaterial.uniforms.uPulse.value = m.pulseWave;
    assemblyMaterial.uniforms.uPointer.value.set(
      cursorState.ndcX,
      cursorState.ndcY
    );

    if (assemblyPointsRef.current) {
      assemblyPointsRef.current.visible = m.particleDissolve < 0.995;
    }

    ambientMaterial.uniforms.uTime.value = t;
    ambientMaterial.uniforms.uPulse.value = m.pulseWave;
    ambientMaterial.uniforms.uReducedMotion.value = reducedMotion ? 1.0 : 0.0;
    ambientMaterial.uniforms.uPointerActive.value =
      cursorState.active && !reducedMotion ? 1.0 : 0.0;
    ambientMaterial.uniforms.uPixelRatio.value = state.gl.getPixelRatio();
    ambientMaterial.uniforms.uPointer.value.set(
      cursorState.ndcX,
      cursorState.ndcY
    );

    if (pulseRingRef.current && pulseRingMatRef.current) {
      const p = m.pulseWave;
      pulseRingRef.current.visible = p > 0.01 && p < 0.99;
      const ringScale = 0.6 + p * 9.5;
      pulseRingRef.current.scale.set(ringScale, ringScale, 1);
      pulseRingMatRef.current.opacity = Math.sin(p * Math.PI) * 0.42;
    }
  });

  return (
    <group>
      <points
        ref={assemblyPointsRef}
        geometry={assemblyGeometry}
        material={assemblyMaterial}
        frustumCulled={false}
      />
      <points
        geometry={ambientGeometry}
        material={ambientMaterial}
        frustumCulled={false}
      />
      {/* Restrained electric-blue initialization pulse wave */}
      <mesh
        ref={pulseRingRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.35, 0]}
        visible={false}
      >
        <ringGeometry args={[0.92, 0.96, 72]} />
        <meshBasicMaterial
          ref={pulseRingMatRef}
          color="#2d8cff"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}
