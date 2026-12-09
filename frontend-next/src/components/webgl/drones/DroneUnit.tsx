"use client";

import { useEffect, useMemo, useRef } from "react";
import { Html } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { DroneDefinition } from "@/lib/drones/droneCatalog";
import { useAuroraStore, type SwarmPhase } from "@/store/useAuroraStore";
import { getSharedDroneAssets, ROTOR_MOUNTS } from "./droneGeometry";

export interface DroneMotionUniforms {
  meshReveal: number;
  navIntensity: number;
  rotorSpeed: number;
  riseY: number;
  scatterProgress: number;
  pulseWave: number;
}

interface DroneUnitProps {
  definition: DroneDefinition;
  motionRef: React.MutableRefObject<DroneMotionUniforms>;
  responsiveScale: number;
  isPortrait: boolean;
  castShadows: boolean;
}

const BG_SLOTS_DESKTOP: readonly [number, number, number][] = [
  [-2.15, 1.28, -1.6],
  [-1.18, 1.62, -2.35],
  [-0.38, 1.18, -1.95],
  [-1.78, -0.78, -1.15],
];

const BG_SLOTS_PORTRAIT: readonly [number, number, number][] = [
  [-1.08, 1.24, -1.2],
  [-0.38, 1.56, -1.75],
  [0.38, 1.56, -1.75],
  [1.08, 1.24, -1.2],
];

const TMP_POS = new THREE.Vector3();
const TMP_QUAT = new THREE.Quaternion();
const TMP_MAT = new THREE.Matrix4();
const UP_VEC = new THREE.Vector3(0, 1, 0);

/**
 * Modular UAV unit wrapper (`DroneAssetAdapter`).
 * Replace the inner airframe group with a `useGLTF` model later without altering
 * the swarm rig, particle assembly, or navigation store.
 */
export function DroneUnit({
  definition,
  motionRef,
  responsiveScale,
  isPortrait,
  castShadows,
}: DroneUnitProps) {
  const rootRef = useRef<THREE.Group>(null);
  const basePosRef = useRef<THREE.Vector3 | null>(null);
  const airframeRef = useRef<THREE.Group>(null);
  const rotorRefs = useRef<Array<THREE.Group | null>>([]);
  const discMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const navMatRefs = useRef<Array<THREE.MeshStandardMaterial | null>>([]);
  const statusSlitMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const swarmPhase: SwarmPhase = useAuroraStore((s) => s.swarmPhase);
  const hoveredDroneId = useAuroraStore((s) => s.hoveredDroneId);
  const selectedDroneId = useAuroraStore((s) => s.selectedDroneId);
  const reducedMotion = useAuroraStore((s) => s.reducedMotion);
  const setHoveredDrone = useAuroraStore((s) => s.setHoveredDrone);
  const selectDrone = useAuroraStore((s) => s.selectDrone);

  const isHovered = hoveredDroneId === definition.id;
  const isSelected = selectedDroneId === definition.id;
  const isInteractive = swarmPhase === "active";

  const assets = useMemo(() => getSharedDroneAssets(), []);

  // Per-drone PBR materials calibrated for dark aerospace void IBL lighting
  const materials = useMemo(() => {
    const matteBody = new THREE.MeshStandardMaterial({
      color: "#171d27",
      metalness: 0.46,
      roughness: 0.42,
      envMapIntensity: 1.15,
      transparent: true,
      opacity: 0,
    });
    const darkTrim = new THREE.MeshStandardMaterial({
      color: "#252e3f",
      metalness: 0.72,
      roughness: 0.28,
      envMapIntensity: 1.25,
      transparent: true,
      opacity: 0,
    });
    const machinedAlloy = new THREE.MeshStandardMaterial({
      color: "#3b475c",
      metalness: 0.88,
      roughness: 0.22,
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 0,
    });
    const bladeCarbon = new THREE.MeshStandardMaterial({
      color: "#1e2430",
      metalness: 0.38,
      roughness: 0.34,
      envMapIntensity: 1.1,
      transparent: true,
      opacity: 0,
    });
    const lensOptic = new THREE.MeshStandardMaterial({
      color: "#0b1e38",
      metalness: 0.92,
      roughness: 0.08,
      emissive: "#1f62b5",
      emissiveIntensity: 0.45,
      envMapIntensity: 1.4,
      transparent: true,
      opacity: 0,
    });
    return { matteBody, darkTrim, machinedAlloy, bladeCarbon, lensOptic };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((mat) => mat.dispose());
    };
  }, [materials]);

  useFrame((state, delta) => {
    const root = rootRef.current;
    const airframe = airframeRef.current;
    if (!root || !airframe) return;

    const m = motionRef.current;
    const t = state.clock.elapsedTime;

    // 1. Position interpolation: assembled -> scattered active navigation -> workspace focus
    const ax = definition.assembledPos[0] * responsiveScale;
    const ay = definition.assembledPos[1] + m.riseY;
    const az = definition.assembledPos[2];

    let tx = definition.activePos[0] * responsiveScale;
    let ty = definition.activePos[1];
    let tz = definition.activePos[2];

    if (swarmPhase === "initializing" || swarmPhase === "returning") {
      tx = definition.activePos[0] * responsiveScale * 1.45;
      ty = definition.activePos[1] + 0.95;
      tz = definition.activePos[2] - 1.8;
    }

    if (isInteractive && selectedDroneId !== null) {
      if (isSelected) {
        tx = isPortrait ? 0 : -0.68 * Math.min(1, responsiveScale + 0.08);
        ty = isPortrait ? 0.72 : 0.16;
        tz = isPortrait ? 2.7 : 2.55;
      } else {
        const unselectedIds = (
          ["COMMAND", "FLEET", "VISION", "ATLAS", "INTEL"] as const
        ).filter((id) => id !== selectedDroneId);
        const bgIdx = Math.max(0, unselectedIds.indexOf(definition.id));
        const slot = isPortrait
          ? BG_SLOTS_PORTRAIT[bgIdx % BG_SLOTS_PORTRAIT.length]
          : BG_SLOTS_DESKTOP[bgIdx % BG_SLOTS_DESKTOP.length];
        tx = slot[0] * (isPortrait ? 1 : responsiveScale);
        ty = slot[1];
        tz = slot[2];
      }
    }

    const s = m.scatterProgress;
    const desiredX = THREE.MathUtils.lerp(ax, tx, s);
    const desiredY = THREE.MathUtils.lerp(ay, ty, s);
    const desiredZ = THREE.MathUtils.lerp(az, tz, s);

    if (!basePosRef.current) {
      basePosRef.current = new THREE.Vector3(desiredX, desiredY, desiredZ);
    } else if (isInteractive && !reducedMotion) {
      basePosRef.current.x = THREE.MathUtils.damp(
        basePosRef.current.x,
        desiredX,
        4.6,
        delta
      );
      basePosRef.current.y = THREE.MathUtils.damp(
        basePosRef.current.y,
        desiredY,
        4.6,
        delta
      );
      basePosRef.current.z = THREE.MathUtils.damp(
        basePosRef.current.z,
        desiredZ,
        4.6,
        delta
      );
    } else {
      basePosRef.current.set(desiredX, desiredY, desiredZ);
    }

    let x = basePosRef.current.x;
    let y = basePosRef.current.y;
    let z = basePosRef.current.z;

    // Subtle independent hover breathing when propellers are spinning
    if (!reducedMotion && m.rotorSpeed > 0.05) {
      const hoverAmp = m.rotorSpeed * (isSelected ? 0.028 : 0.052);
      y += Math.sin(t * 1.45 + definition.phaseOffset) * hoverAmp;
      x += Math.cos(t * 0.85 + definition.phaseOffset) * hoverAmp * 0.36;
      z += Math.sin(t * 0.72 + definition.phaseOffset * 1.3) * hoverAmp * 0.3;
    }

    root.position.set(x, y, z);

    // 2. Orientation: slight aerodynamic micro-tilt, turning softly toward camera when selected
    if (isSelected && isInteractive) {
      TMP_POS.copy(state.camera.position);
      TMP_POS.y = root.position.y - 0.14;
      TMP_MAT.lookAt(TMP_POS, root.position, UP_VEC);
      TMP_QUAT.setFromRotationMatrix(TMP_MAT);
      airframe.quaternion.slerp(TMP_QUAT, reducedMotion ? 1 : Math.min(1, delta * 5.2));
    } else {
      const dispersalArc = s > 0.02 && s < 0.98 ? Math.sin(Math.PI * s) : 0;
      const outwardSign = tx >= ax ? -1 : 1;
      const targetPitch =
        (!reducedMotion && m.rotorSpeed > 0.1
          ? Math.sin(t * 1.15 + definition.phaseOffset) * 0.035
          : 0) -
        (reducedMotion ? 0 : dispersalArc * 0.14);
      const targetRoll =
        (!reducedMotion && m.rotorSpeed > 0.1
          ? Math.cos(t * 0.95 + definition.phaseOffset) * 0.04
          : 0) +
        (reducedMotion ? 0 : outwardSign * dispersalArc * 0.22);
      const targetYaw = THREE.MathUtils.lerp(0, definition.yawBias, s);

      TMP_QUAT.setFromEuler(new THREE.Euler(targetPitch, targetYaw, targetRoll));
      airframe.quaternion.slerp(TMP_QUAT, reducedMotion ? 1 : Math.min(1, delta * 4.0));
    }

    // 3. Emergence opacity fade-in + subtle peripheral attenuation in Overview
    const overviewAttenuation =
      isInteractive && selectedDroneId === null && !isHovered ? 0.72 : 1;
    const reveal = THREE.MathUtils.clamp(m.meshReveal, 0, 1) * overviewAttenuation;
    airframe.visible = reveal > 0.01;
    materials.matteBody.opacity = reveal;
    materials.darkTrim.opacity = reveal;
    materials.machinedAlloy.opacity = reveal;
    materials.bladeCarbon.opacity = reveal;
    materials.lensOptic.opacity = reveal;

    // 4. Counter-rotating rotor spin + motion blur disc
    const spinRate = reducedMotion ? 2.5 : 32.0;
    for (let i = 0; i < ROTOR_MOUNTS.length; i++) {
      const rotor = rotorRefs.current[i];
      if (rotor) {
        rotor.rotation.y +=
          delta * spinRate * m.rotorSpeed * ROTOR_MOUNTS[i].spinDirection;
      }
      const discMat = discMatRefs.current[i];
      if (discMat) {
        discMat.opacity = reveal * m.rotorSpeed * (isSelected || isHovered ? 0.16 : 0.09);
      }
    }

    // 5. Electric-blue navigation lights + hover/selection highlight
    const strobe =
      0.86 + 0.14 * Math.sin(t * 3.8 + definition.phaseOffset * 1.7);
    const highlightBoost = isSelected ? 2.3 : isHovered ? 1.85 : 1.0;
    const pulseBoost = 1.0 + m.pulseWave * 2.2;
    const navLevel = m.navIntensity * strobe * highlightBoost * pulseBoost;

    for (let i = 0; i < navMatRefs.current.length; i++) {
      const navMat = navMatRefs.current[i];
      if (navMat) {
        navMat.emissiveIntensity = navLevel * 1.8;
        navMat.opacity = reveal;
      }
    }
    if (statusSlitMatRef.current) {
      statusSlitMatRef.current.emissiveIntensity =
        m.navIntensity * (isSelected ? 2.2 : isHovered ? 1.4 : 0.65) * pulseBoost;
      statusSlitMatRef.current.opacity = reveal;
    }

    if (ringMatRef.current) {
      const targetRingOpacity =
        isInteractive && (isSelected || isHovered)
          ? isSelected
            ? 0.65
            : 0.28
          : 0.0;
      ringMatRef.current.opacity = THREE.MathUtils.lerp(
        ringMatRef.current.opacity,
        targetRingOpacity,
        reducedMotion ? 1 : Math.min(1, delta * 9)
      );
    }
  });

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    if (!isInteractive) return;
    e.stopPropagation();
    setHoveredDrone(definition.id);
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    if (!isInteractive) return;
    e.stopPropagation();
    if (useAuroraStore.getState().hoveredDroneId === definition.id) {
      setHoveredDrone(null);
    }
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (!isInteractive) return;
    e.stopPropagation();
    selectDrone(definition.id);
  };

  return (
    <group ref={rootRef} name={`drone-${definition.id}`}>
      {/* Generous invisible hit volume for crisp pointer/touch picking */}
      <mesh
        geometry={assets.hitVolumeGeo}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
        visible={false}
      />

      {/* Restrained orbital selection ring */}
      <mesh
        geometry={assets.selectionRingGeo}
        position={[0, -0.22, 0]}
        rotation={[0, 0, 0]}
      >
        <meshBasicMaterial
          ref={ringMatRef}
          color="#2d8cff"
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Modular Industrial Quadcopter Airframe */}
      <group ref={airframeRef} scale={0.92}>
        {/* Primary Stealth Fuselage */}
        <mesh
          geometry={assets.fuselageGeo}
          material={materials.matteBody}
          castShadow={castShadows}
          receiveShadow={castShadows}
        />
        <mesh
          geometry={assets.canopyGeo}
          material={materials.darkTrim}
          castShadow={castShadows}
        />
        <mesh
          geometry={assets.batteryPackGeo}
          material={materials.machinedAlloy}
          castShadow={castShadows}
        />
        <mesh
          geometry={assets.gnssDomeGeo}
          material={materials.darkTrim}
          position={[0, 0.088, -0.02]}
        />

        {/* Dorsal Electric-Blue Telemetry Status Slit */}
        <mesh position={[0, 0.085, 0.14]}>
          <boxGeometry args={[0.055, 0.008, 0.028]} />
          <meshStandardMaterial
            ref={statusSlitMatRef}
            color="#0b1f3a"
            emissive="#2d8cff"
            emissiveIntensity={0}
            roughness={0.2}
            transparent
            opacity={0}
          />
        </mesh>

        {/* Twin Carbon-Titanium Landing Skids */}
        <mesh
          geometry={assets.skidLeftGeo}
          material={materials.darkTrim}
          castShadow={castShadows}
        />
        <mesh
          geometry={assets.skidRightGeo}
          material={materials.darkTrim}
          castShadow={castShadows}
        />

        {/* Ventral EO/IR Gimbal & Role-Specific Sensor Assembly */}
        <group position={[0, -0.078, 0.16]}>
          <mesh
            geometry={assets.gimbalYokeGeo}
            material={materials.machinedAlloy}
          />
          <mesh
            geometry={assets.gimbalTurretGeo}
            material={materials.darkTrim}
            position={[0, -0.042, 0.01]}
            scale={definition.id === "VISION" ? 1.18 : 0.96}
          />
          <mesh
            geometry={assets.lensGeo}
            material={materials.lensOptic}
            position={[0, -0.044, 0.046]}
            scale={definition.id === "VISION" ? 1.2 : 0.95}
          />
        </group>

        {/* Role-specific upper telemetry whips for COMMAND / INTEL */}
        {(definition.id === "COMMAND" || definition.id === "INTEL") && (
          <>
            <mesh
              geometry={assets.antennaGeo}
              material={materials.machinedAlloy}
              position={[-0.045, 0.145, -0.25]}
              rotation={[-0.18, 0, 0.1]}
            />
            <mesh
              geometry={assets.antennaGeo}
              material={materials.machinedAlloy}
              position={[0.045, 0.145, -0.25]}
              rotation={[-0.18, 0, -0.1]}
            />
          </>
        )}

        {/* 4 Carbon Arms, Machined Motor Bells, Nav LEDs & Counter-Rotating Props */}
        {ROTOR_MOUNTS.map((mount, idx) => (
          <group key={idx}>
            <mesh
              geometry={assets.armGeometries[idx]}
              material={materials.matteBody}
              castShadow={castShadows}
            />
            <group position={mount.position}>
              <mesh
                geometry={assets.motorBellGeo}
                material={materials.machinedAlloy}
                castShadow={castShadows}
              />
              {/* Under-arm electric-blue navigation micro-LED */}
              <mesh
                geometry={assets.navLedGeo}
                position={[0, -0.036, 0]}
              >
                <meshStandardMaterial
                  ref={(el) => {
                    navMatRefs.current[idx] = el;
                  }}
                  color="#184785"
                  emissive="#2d8cff"
                  emissiveIntensity={0}
                  roughness={0.15}
                  transparent
                  opacity={0}
                />
              </mesh>
              {/* Rotating Propeller Assembly */}
              <group
                ref={(el) => {
                  rotorRefs.current[idx] = el;
                }}
                position={[0, 0.046, 0]}
              >
                <mesh
                  geometry={assets.bladeGeo}
                  material={materials.bladeCarbon}
                  rotation={[0, mount.armAngle, 0]}
                />
                <mesh
                  geometry={assets.rotorCapGeo}
                  material={materials.machinedAlloy}
                />
              </group>
              {/* Subtle translucent motion-blur rotor disc */}
              <mesh
                geometry={assets.rotorDiscGeo}
                position={[0, 0.048, 0]}
              >
                <meshBasicMaterial
                  ref={(el) => {
                    discMatRefs.current[idx] = el;
                  }}
                  color="#6db2ff"
                  transparent
                  opacity={0}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
            </group>
          </group>
        ))}
      </group>

      {/* Hover / Selected Designation Readout (Desktop Active Navigation Only; Mobile uses top banner) */}
      {/* Hover Designation Readout in Swarm Overview only (avoids HUD clutter during open workspace) */}
      {isInteractive && isHovered && selectedDroneId === null && (
        <Html
          position={[0, 0.56, 0]}
          center
          distanceFactor={12}
          style={{ pointerEvents: "none" }}
        >
          <div className="aurora-glass hidden whitespace-nowrap border px-3 py-1 sm:block">
            <div className="flex items-center gap-2">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--aurora-accent-blue)]" />
              <span className="text-xs font-medium text-[#f2f3f5]">
                {definition.id.charAt(0) + definition.id.slice(1).toLowerCase()}
              </span>
              <span className="text-xs font-normal text-[#a1a7b3]">
                {definition.designation}
              </span>
            </div>
          </div>
        </Html>
      )}
    </group>
  );
}
