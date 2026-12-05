import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export interface RotorMount {
  position: [number, number, number];
  spinDirection: 1 | -1;
  armAngle: number;
}

export const ROTOR_MOUNTS: readonly RotorMount[] = [
  { position: [-0.46, 0.08, 0.46], spinDirection: 1, armAngle: Math.PI * 0.75 },
  { position: [0.46, 0.08, 0.46], spinDirection: -1, armAngle: Math.PI * 0.25 },
  { position: [-0.46, 0.08, -0.46], spinDirection: -1, armAngle: -Math.PI * 0.75 },
  { position: [0.46, 0.08, -0.46], spinDirection: 1, armAngle: -Math.PI * 0.25 },
] as const;

export interface SharedDroneAssets {
  fuselageGeo: THREE.BufferGeometry;
  canopyGeo: THREE.BufferGeometry;
  batteryPackGeo: THREE.BufferGeometry;
  gnssDomeGeo: THREE.BufferGeometry;
  armGeometries: THREE.BufferGeometry[];
  motorBellGeo: THREE.BufferGeometry;
  rotorCapGeo: THREE.BufferGeometry;
  bladeGeo: THREE.BufferGeometry;
  rotorDiscGeo: THREE.BufferGeometry;
  skidLeftGeo: THREE.BufferGeometry;
  skidRightGeo: THREE.BufferGeometry;
  gimbalYokeGeo: THREE.BufferGeometry;
  gimbalTurretGeo: THREE.BufferGeometry;
  lensGeo: THREE.BufferGeometry;
  navLedGeo: THREE.BufferGeometry;
  antennaGeo: THREE.BufferGeometry;
  selectionRingGeo: THREE.BufferGeometry;
  hitVolumeGeo: THREE.BufferGeometry;
  sampleSurfacePoints: (count: number) => Float32Array;
}

let cachedAssets: SharedDroneAssets | null = null;

function createFuselageGeometry(): THREE.BufferGeometry {
  // Top-down faceted stealth chassis outline (Z is forward/aft, X is lateral)
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.38);
  shape.lineTo(0.085, 0.31);
  shape.lineTo(0.135, 0.14);
  shape.lineTo(0.145, -0.1);
  shape.lineTo(0.115, -0.32);
  shape.lineTo(0.055, -0.39);
  shape.lineTo(-0.055, -0.39);
  shape.lineTo(-0.115, -0.32);
  shape.lineTo(-0.145, -0.1);
  shape.lineTo(-0.135, 0.14);
  shape.lineTo(-0.085, 0.31);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.075,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -0.035, 0);
  geo.computeVertexNormals();
  return geo;
}

function createCanopyGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.25);
  shape.lineTo(0.068, 0.17);
  shape.lineTo(0.08, -0.15);
  shape.lineTo(0.045, -0.25);
  shape.lineTo(-0.045, -0.25);
  shape.lineTo(-0.08, -0.15);
  shape.lineTo(-0.068, 0.17);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.04, -0.01);
  geo.computeVertexNormals();
  return geo;
}

function createBatteryPackGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.065, -0.14);
  shape.lineTo(0.065, -0.14);
  shape.lineTo(0.055, -0.35);
  shape.lineTo(-0.055, -0.35);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.045, 0);
  geo.computeVertexNormals();
  return geo;
}

function createGnssDomeGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.046, 0.014),
    new THREE.Vector2(0.038, 0.028),
    new THREE.Vector2(0.022, 0.036),
    new THREE.Vector2(0.0, 0.038),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.computeVertexNormals();
  return geo;
}

function createArmGeometry(targetPos: [number, number, number]): THREE.BufferGeometry {
  const [tx, ty, tz] = targetPos;
  const dirX = Math.sign(tx);
  const dirZ = Math.sign(tz);

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(dirX * 0.095, 0.005, dirZ * 0.14),
    new THREE.Vector3(tx * 0.48, 0.038, tz * 0.48),
    new THREE.Vector3(tx * 0.86, ty - 0.01, tz * 0.86),
    new THREE.Vector3(tx, ty - 0.015, tz),
  ]);

  const geo = new THREE.TubeGeometry(curve, 16, 0.022, 8, false);
  geo.computeVertexNormals();
  return geo;
}

function createMotorBellGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.025),
    new THREE.Vector2(0.038, -0.025),
    new THREE.Vector2(0.048, -0.01),
    new THREE.Vector2(0.052, 0.022),
    new THREE.Vector2(0.046, 0.038),
    new THREE.Vector2(0.016, 0.042),
    new THREE.Vector2(0.0, 0.042),
  ];
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.computeVertexNormals();
  return geo;
}

function createRotorCapGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.022, 0.0),
    new THREE.Vector2(0.018, 0.014),
    new THREE.Vector2(0.006, 0.024),
    new THREE.Vector2(0.0, 0.026),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

function createDualBladeGeometry(): THREE.BufferGeometry {
  // Single balanced dual-tip swept airfoil propeller
  const shape = new THREE.Shape();
  shape.moveTo(-0.34, -0.009);
  shape.quadraticCurveTo(-0.18, 0.028, -0.025, 0.015);
  shape.lineTo(0.025, 0.015);
  shape.quadraticCurveTo(0.18, 0.026, 0.34, 0.008);
  shape.quadraticCurveTo(0.355, 0.0, 0.34, -0.009);
  shape.quadraticCurveTo(0.18, -0.018, 0.025, -0.014);
  shape.lineTo(-0.025, -0.014);
  shape.quadraticCurveTo(-0.18, -0.022, -0.34, -0.009);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.005,
    bevelEnabled: true,
    bevelThickness: 0.0015,
    bevelSize: 0.0015,
    bevelSegments: 1,
    curveSegments: 10,
  });
  geo.rotateX(-Math.PI / 2 + 0.09);
  geo.translate(0, 0.002, 0);
  geo.computeVertexNormals();
  return geo;
}

function createLandingSkidGeometry(side: -1 | 1): THREE.BufferGeometry {
  const xOuter = side * 0.175;
  const xInner = side * 0.09;

  const railCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(xOuter, -0.17, 0.25),
    new THREE.Vector3(xOuter, -0.195, 0.14),
    new THREE.Vector3(xOuter, -0.195, -0.16),
    new THREE.Vector3(xOuter, -0.17, -0.26),
  ]);
  const strutFront = new THREE.CatmullRomCurve3([
    new THREE.Vector3(xInner, -0.04, 0.13),
    new THREE.Vector3(xOuter * 0.85, -0.12, 0.14),
    new THREE.Vector3(xOuter, -0.19, 0.13),
  ]);
  const strutRear = new THREE.CatmullRomCurve3([
    new THREE.Vector3(xInner, -0.04, -0.14),
    new THREE.Vector3(xOuter * 0.85, -0.12, -0.15),
    new THREE.Vector3(xOuter, -0.19, -0.15),
  ]);

  const rail = new THREE.TubeGeometry(railCurve, 18, 0.01, 6, false);
  const front = new THREE.TubeGeometry(strutFront, 8, 0.009, 6, false);
  const rear = new THREE.TubeGeometry(strutRear, 8, 0.009, 6, false);

  const merged = mergeGeometries([rail, front, rear], false);
  rail.dispose();
  front.dispose();
  rear.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createGimbalTurretGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.042),
    new THREE.Vector2(0.028, -0.042),
    new THREE.Vector2(0.048, -0.026),
    new THREE.Vector2(0.052, 0.0),
    new THREE.Vector2(0.044, 0.032),
    new THREE.Vector2(0.02, 0.046),
    new THREE.Vector2(0.0, 0.046),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.computeVertexNormals();
  return geo;
}

export function getSharedDroneAssets(): SharedDroneAssets {
  if (cachedAssets) return cachedAssets;

  const fuselageGeo = createFuselageGeometry();
  const canopyGeo = createCanopyGeometry();
  const batteryPackGeo = createBatteryPackGeometry();
  const gnssDomeGeo = createGnssDomeGeometry();
  const armGeometries = ROTOR_MOUNTS.map((m) => createArmGeometry(m.position));
  const motorBellGeo = createMotorBellGeometry();
  const rotorCapGeo = createRotorCapGeometry();
  const bladeGeo = createDualBladeGeometry();
  const rotorDiscGeo = new THREE.RingGeometry(0.05, 0.345, 32);
  rotorDiscGeo.rotateX(-Math.PI / 2);

  const skidLeftGeo = createLandingSkidGeometry(-1);
  const skidRightGeo = createLandingSkidGeometry(1);
  const gimbalYokeGeo = new THREE.BoxGeometry(0.095, 0.026, 0.065);
  const gimbalTurretGeo = createGimbalTurretGeometry();
  const lensGeo = new THREE.CylinderGeometry(0.024, 0.026, 0.026, 16);
  lensGeo.rotateX(Math.PI / 2);

  const navLedGeo = new THREE.SphereGeometry(0.015, 10, 10);
  const antennaGeo = new THREE.CylinderGeometry(0.003, 0.0045, 0.14, 8);
  const selectionRingGeo = new THREE.RingGeometry(0.76, 0.785, 64);
  selectionRingGeo.rotateX(-Math.PI / 2);

  const hitVolumeGeo = new THREE.CylinderGeometry(0.88, 0.88, 0.44, 16);

  // Build unified proxy mesh for surface particle sampling during landing emergence
  const sampleParts: THREE.BufferGeometry[] = [
    fuselageGeo.clone().toNonIndexed(),
    canopyGeo.clone().toNonIndexed(),
    skidLeftGeo.clone().toNonIndexed(),
    skidRightGeo.clone().toNonIndexed(),
    ...armGeometries.map((arm) => arm.clone().toNonIndexed()),
  ];

  for (const mount of ROTOR_MOUNTS) {
    const bell = motorBellGeo.clone().toNonIndexed();
    bell.translate(mount.position[0], mount.position[1], mount.position[2]);
    sampleParts.push(bell);

    const ringProxy = new THREE.TorusGeometry(0.28, 0.012, 4, 18).toNonIndexed();
    ringProxy.rotateX(Math.PI / 2);
    ringProxy.translate(mount.position[0], mount.position[1] + 0.045, mount.position[2]);
    sampleParts.push(ringProxy);
  }

  // Strip mismatched attributes before merging for MeshSurfaceSampler
  const normalizedParts = sampleParts.map((part) => {
    const pos = part.getAttribute("position");
    const clean = new THREE.BufferGeometry();
    clean.setAttribute("position", pos.clone());
    part.dispose();
    return clean;
  });

  const mergedProxyGeo = mergeGeometries(normalizedParts, false);
  normalizedParts.forEach((p) => p.dispose());

  const samplerMesh = new THREE.Mesh(mergedProxyGeo);
  const sampler = new MeshSurfaceSampler(samplerMesh).build();

  const sampleSurfacePoints = (count: number): Float32Array => {
    const out = new Float32Array(count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      sampler.sample(v);
      out[i * 3] = v.x;
      out[i * 3 + 1] = v.y;
      out[i * 3 + 2] = v.z;
    }
    return out;
  };

  cachedAssets = {
    fuselageGeo,
    canopyGeo,
    batteryPackGeo,
    gnssDomeGeo,
    armGeometries,
    motorBellGeo,
    rotorCapGeo,
    bladeGeo,
    rotorDiscGeo,
    skidLeftGeo,
    skidRightGeo,
    gimbalYokeGeo,
    gimbalTurretGeo,
    lensGeo,
    navLedGeo,
    antennaGeo,
    selectionRingGeo,
    hitVolumeGeo,
    sampleSurfacePoints,
  };

  return cachedAssets;
}
