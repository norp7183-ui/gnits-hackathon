"use client";

import { useEffect, useRef } from "react";
import { useGSAP } from "@gsap/react";
import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import * as THREE from "three";
import { DRONE_DEFINITIONS } from "@/lib/drones/droneCatalog";
import { cursorState } from "@/lib/three/cursorState";
import { useAuroraStore } from "@/store/useAuroraStore";
import { DroneUnit, type DroneMotionUniforms } from "./drones/DroneUnit";
import { PlatformStage } from "./PlatformStage";
import { SwarmParticles, type SwarmParticleUniforms } from "./SwarmParticles";

interface RigMotionState
  extends DroneMotionUniforms,
    SwarmParticleUniforms {
  assembleProgress: number;
  particleDissolve: number;
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
}

const LOOK_TARGET = new THREE.Vector3();

export function SwarmRig() {
  const { camera, size, gl } = useThree();
  const perfTimerRef = useRef(0);
  const swarmPhase = useAuroraStore((s) => s.swarmPhase);
  const selectedDroneId = useAuroraStore((s) => s.selectedDroneId);
  const reducedMotion = useAuroraStore((s) => s.reducedMotion);
  const qualityTier = useAuroraStore((s) => s.qualityTier);
  const setSwarmPhase = useAuroraStore((s) => s.setSwarmPhase);
  const setWordmarkVisible = useAuroraStore((s) => s.setWordmarkVisible);
  const completeInitialization = useAuroraStore(
    (s) => s.completeInitialization
  );

  const aspect = size.width / Math.max(1, size.height);
  const isPortrait = aspect < 0.92;
  const responsiveScale = isPortrait
    ? Math.max(0.32, Math.min(0.42, aspect * 0.78))
    : aspect < 1.25
      ? 0.76
      : 1.0;
  const baseAssembledZ = isPortrait ? 12.6 : 8.8;
  const baseActiveZ = isPortrait ? 15.8 : 11.2;

  const motionRef = useRef<RigMotionState>({
    assembleProgress: 0,
    particleDissolve: 0,
    meshReveal: 0,
    navIntensity: 0,
    rotorSpeed: 0,
    riseY: -1.1,
    scatterProgress: 0,
    pulseWave: 0,
    camX: 0,
    camY: 1.9,
    camZ: 12.2,
    lookX: 0,
    lookY: -0.35,
    lookZ: 0,
  });

  const cursorLightRef = useRef<THREE.PointLight>(null);
  const landingDoneRef = useRef(false);
  const scatterStartedRef = useRef(false);
  const returnStartedRef = useRef(false);

  // Timeline 1: Landing particle emergence -> formation -> GUARDIAN wordmark
  useGSAP(
    () => {
      const currentPhase = useAuroraStore.getState().swarmPhase;
      if (
        landingDoneRef.current ||
        currentPhase === "active" ||
        currentPhase === "returning"
      ) {
        return;
      }
      const m = motionRef.current;

      if (currentPhase === "assembled") {
        m.assembleProgress = 1;
        m.particleDissolve = 1;
        m.meshReveal = 1;
        m.navIntensity = 1;
        m.rotorSpeed = reducedMotion ? 0.25 : 1;
        m.riseY = 0;
        m.camX = 0;
        m.camY = 1.45;
        m.camZ = baseAssembledZ;
        m.lookX = 0;
        m.lookY = -0.45;
        m.lookZ = 0;
        landingDoneRef.current = true;
        setWordmarkVisible(true);
        return;
      }

      if (reducedMotion) {
        const tl = gsap.timeline({
          onComplete: () => {
            landingDoneRef.current = true;
            if (useAuroraStore.getState().swarmPhase === "emerging") {
              setSwarmPhase("assembled");
            }
          },
        });
        tl.to(m, {
          assembleProgress: 1,
          particleDissolve: 1,
          meshReveal: 1,
          navIntensity: 1,
          rotorSpeed: 0.25,
          riseY: 0,
          camX: 0,
          camY: 1.45,
          camZ: baseAssembledZ,
          lookX: 0,
          lookY: -0.45,
          lookZ: 0,
          duration: 0.24,
          ease: "power2.out",
        }).call(() => setWordmarkVisible(true), undefined, 0.08);
        return () => {
          tl.kill();
        };
      }

      const tl = gsap.timeline({
        onComplete: () => {
          landingDoneRef.current = true;
          if (useAuroraStore.getState().swarmPhase === "emerging") {
            setSwarmPhase("assembled");
          }
        },
      });

      tl.to(
        m,
        {
          assembleProgress: 1,
          duration: 2.1,
          ease: "power2.inOut",
        },
        0.15
      )
        .to(
          m,
          {
            camY: 1.45,
            camZ: baseAssembledZ,
            lookY: -0.45,
            duration: 2.7,
            ease: "power2.inOut",
          },
          0.1
        )
        .to(
          m,
          {
            meshReveal: 1,
            particleDissolve: 1,
            duration: 0.95,
            ease: "power2.out",
          },
          1.5
        )
        .to(
          m,
          {
            navIntensity: 1,
            duration: 0.65,
            ease: "power2.out",
          },
          2.1
        )
        .to(
          m,
          {
            rotorSpeed: 1,
            duration: 0.85,
            ease: "power2.inOut",
          },
          2.25
        )
        .to(
          m,
          {
            riseY: 0,
            duration: 1.05,
            ease: "power3.out",
          },
          2.3
        )
        .call(
          () => {
            if (useAuroraStore.getState().swarmPhase === "emerging") {
              setWordmarkVisible(true);
            }
          },
          undefined,
          2.55
        );

      return () => {
        tl.kill();
      };
    },
    { dependencies: [reducedMotion] }
  );

  // Timeline 2: INITIALIZE SWARM -> pulse -> coordinated outward departure + fade before unmount
  useGSAP(
    () => {
      if (swarmPhase !== "initializing") {
        scatterStartedRef.current = false;
        return;
      }
      if (scatterStartedRef.current) return;
      scatterStartedRef.current = true;
      const m = motionRef.current;

      const tl = gsap.timeline({
        onComplete: () => {
          m.pulseWave = 0;
          completeInitialization();
        },
      });

      if (reducedMotion) {
        tl.to(m, {
          scatterProgress: 0.55,
          meshReveal: 0,
          navIntensity: 0,
          pulseWave: 0,
          camY: 1.85,
          camZ: baseActiveZ,
          lookY: 0.05,
          duration: 0.22,
          ease: "power2.out",
        });
        return () => {
          tl.kill();
        };
      }

      tl.to(
        m,
        {
          pulseWave: 1,
          duration: 0.28,
          ease: "power2.out",
        },
        0
      )
        .to(
          m,
          {
            pulseWave: 0,
            duration: 0.44,
            ease: "power2.in",
          },
          0.28
        )
        .to(
          m,
          {
            scatterProgress: 1,
            duration: 0.98,
            ease: "power3.inOut",
          },
          0.08
        )
        .to(
          m,
          {
            meshReveal: 0,
            navIntensity: 0,
            duration: 0.62,
            ease: "power2.in",
          },
          0.44
        )
        .to(
          m,
          {
            camY: 1.85,
            camZ: baseActiveZ,
            lookY: 0.05,
            duration: 0.98,
            ease: "power2.inOut",
          },
          0.08
        );

      return () => {
        tl.kill();
      };
    },
    { dependencies: [swarmPhase, reducedMotion] }
  );

  // Timeline 3: ESC -> smooth return into Overview formation + coordinated wordmark/button
  useGSAP(
    () => {
      if (swarmPhase !== "returning") {
        returnStartedRef.current = false;
        return;
      }
      if (returnStartedRef.current) return;
      returnStartedRef.current = true;
      landingDoneRef.current = true;

      const m = motionRef.current;
      m.assembleProgress = 1;
      m.particleDissolve = 1;
      m.scatterProgress = 1;
      m.meshReveal = 0;
      m.navIntensity = 0;
      m.rotorSpeed = reducedMotion ? 0.25 : 0.7;
      m.riseY = 0;
      m.pulseWave = 0;
      m.camX = 0;
      m.camY = 1.85;
      m.camZ = baseActiveZ;
      m.lookX = 0;
      m.lookY = 0.05;
      m.lookZ = 0;

      const tl = gsap.timeline({
        onComplete: () => {
          if (useAuroraStore.getState().swarmPhase === "returning") {
            setSwarmPhase("assembled");
          }
        },
      });

      if (reducedMotion) {
        tl.to(m, {
          scatterProgress: 0,
          meshReveal: 1,
          navIntensity: 1,
          rotorSpeed: 0.25,
          camY: 1.45,
          camZ: baseAssembledZ,
          lookY: -0.45,
          duration: 0.22,
          ease: "power2.out",
        }).call(
          () => {
            if (useAuroraStore.getState().swarmPhase === "returning") {
              setWordmarkVisible(true);
            }
          },
          undefined,
          0.05
        );
        return () => {
          tl.kill();
        };
      }

      tl.to(
        m,
        {
          scatterProgress: 0,
          duration: 1.05,
          ease: "power3.out",
        },
        0
      )
        .to(
          m,
          {
            meshReveal: 1,
            navIntensity: 1,
            rotorSpeed: 1,
            duration: 0.75,
            ease: "power2.out",
          },
          0
        )
        .to(
          m,
          {
            camY: 1.45,
            camZ: baseAssembledZ,
            lookY: -0.45,
            duration: 1.05,
            ease: "power3.out",
          },
          0
        )
        .call(
          () => {
            if (useAuroraStore.getState().swarmPhase === "returning") {
              setWordmarkVisible(true);
            }
          },
          undefined,
          0.45
        );

      return () => {
        tl.kill();
      };
    },
    { dependencies: [swarmPhase, reducedMotion] }
  );

  // Adapt camera Z smoothly when viewport orientation changes after intro
  useEffect(() => {
    const m = motionRef.current;
    if (swarmPhase === "assembled") {
      m.camZ = baseAssembledZ;
    } else if (swarmPhase === "active") {
      m.camZ = baseActiveZ;
    }
  }, [baseActiveZ, baseAssembledZ, swarmPhase]);

  useFrame((_, delta) => {
    const m = motionRef.current;

    // Publish lightweight diagnostic telemetry every ~1.5s without React re-renders
    perfTimerRef.current += delta;
    if (perfTimerRef.current >= 1.5 && typeof window !== "undefined") {
      perfTimerRef.current = 0;
      (
        window as unknown as {
          __AURORA_PERF__?: Record<string, number | string>;
        }
      ).__AURORA_PERF__ = {
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        points: gl.info.render.points,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        programs: gl.info.programs?.length ?? 0,
        dpr: Number(gl.getPixelRatio().toFixed(2)),
        qualityTier,
      };
    }

    // Gentle cursor-reactive camera parallax (restrained cinematic framing)
    const parallaxScale = reducedMotion ? 0 : swarmPhase === "active" ? 0.34 : 0.18;
    const pointerX = cursorState.active ? cursorState.ndcX : 0;
    const pointerY = cursorState.active ? cursorState.ndcY : 0;

    // Workspace focus camera choreography vs Swarm Overview framing
    let targetCamX = m.camX;
    let targetCamY = m.camY;
    let targetCamZ = m.camZ;
    let targetLookX = m.lookX;
    let targetLookY = m.lookY;
    let targetLookZ = m.lookZ;

    if (swarmPhase === "active" && selectedDroneId) {
      if (isPortrait) {
        targetCamX = 0;
        targetCamY = 1.32;
        targetCamZ = 9.8;
        targetLookX = 0;
        targetLookY = -1.95;
        targetLookZ = 0;
      } else {
        targetCamX = 1.42;
        targetCamY = 0.96;
        targetCamZ = 7.6;
        targetLookX = 1.42;
        targetLookY = 0.16;
        targetLookZ = 0;
      }
    }

    const desiredCamX = targetCamX + pointerX * parallaxScale;
    const desiredCamY = targetCamY + pointerY * (parallaxScale * 0.55);
    const desiredCamZ = targetCamZ;

    const dampFactor = reducedMotion ? 18 : 3.8;
    camera.position.x = THREE.MathUtils.damp(
      camera.position.x,
      desiredCamX,
      dampFactor,
      delta
    );
    camera.position.y = THREE.MathUtils.damp(
      camera.position.y,
      desiredCamY,
      dampFactor,
      delta
    );
    camera.position.z = THREE.MathUtils.damp(
      camera.position.z,
      desiredCamZ,
      dampFactor,
      delta
    );

    LOOK_TARGET.set(
      THREE.MathUtils.damp(LOOK_TARGET.x, targetLookX, dampFactor, delta),
      THREE.MathUtils.damp(LOOK_TARGET.y, targetLookY, dampFactor, delta),
      THREE.MathUtils.damp(LOOK_TARGET.z, targetLookZ, dampFactor, delta)
    );
    camera.lookAt(LOOK_TARGET);

    // Subtle cursor-reactive electric-blue fill light
    if (cursorLightRef.current) {
      const lx = pointerX * 4.5;
      const ly = 1.4 + pointerY * 2.2;
      cursorLightRef.current.position.x = THREE.MathUtils.damp(
        cursorLightRef.current.position.x,
        lx,
        5.5,
        delta
      );
      cursorLightRef.current.position.y = THREE.MathUtils.damp(
        cursorLightRef.current.position.y,
        ly,
        5.5,
        delta
      );
      cursorLightRef.current.intensity = cursorState.active ? 1.35 : 0.7;
    }
  });

  const castShadows = qualityTier !== "low";

  return (
    <>
      <PlatformStage qualityTier={qualityTier} />

      {/* Restrained Aerospace Key, Blue-White Rim & Cursor-Reactive Lighting */}
      <ambientLight intensity={0.22} color="#9ab2d4" />
      <directionalLight
        position={[4.5, 9.5, 5.5]}
        intensity={1.85}
        color="#ddeaff"
        castShadow={castShadows}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={26}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-bias={-0.0005}
      />
      <directionalLight
        position={[-6.5, 3.8, -5.5]}
        intensity={1.45}
        color="#5da8ff"
      />
      <directionalLight
        position={[6.0, 2.2, -3.5]}
        intensity={0.85}
        color="#385882"
      />
      <pointLight
        ref={cursorLightRef}
        position={[0, 1.4, 4.2]}
        intensity={0.75}
        distance={14}
        decay={2}
        color="#3b94ff"
      />

      {/* Particle Emergence & Multi-Depth Blue-White Ambient Field */}
      <SwarmParticles
        motionRef={motionRef}
        responsiveScale={responsiveScale}
        reducedMotion={reducedMotion}
        qualityTier={qualityTier}
        isPortrait={isPortrait}
      />

      {/* Five Primary Navigation UAVs */}
      {DRONE_DEFINITIONS.map((drone) => (
        <DroneUnit
          key={drone.id}
          definition={drone}
          motionRef={motionRef}
          responsiveScale={responsiveScale}
          isPortrait={isPortrait}
          castShadows={castShadows}
        />
      ))}
    </>
  );
}
