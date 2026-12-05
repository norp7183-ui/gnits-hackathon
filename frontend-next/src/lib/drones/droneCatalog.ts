export type DroneId = "COMMAND" | "FLEET" | "VISION" | "ATLAS" | "INTEL";

export interface DroneDefinition {
  id: DroneId;
  label: string;
  code: string;
  designation: string;
  /** Tight coordinated formation coordinates prior to Initialize swarm */
  assembledPos: [number, number, number];
  /** Designated navigation constellation coordinates after scatter */
  activePos: [number, number, number];
  /** Hover phase offset in radians so drones breathe independently */
  phaseOffset: number;
  /** Subtle role yaw bias in swarm constellation */
  yawBias: number;
}

export const DRONE_DEFINITIONS: readonly DroneDefinition[] = [
  {
    id: "COMMAND",
    label: "Command",
    code: "UAV-01",
    designation: "Mission management",
    assembledPos: [0, 0.38, 0.75],
    activePos: [0, 1.35, -0.3],
    phaseOffset: 0.0,
    yawBias: 0.0,
  },
  {
    id: "FLEET",
    label: "Fleet",
    code: "UAV-02",
    designation: "UAV fleet monitoring",
    assembledPos: [-1.45, 0.08, 0.15],
    activePos: [-3.45, 0.42, 0.85],
    phaseOffset: 1.3,
    yawBias: 0.24,
  },
  {
    id: "VISION",
    label: "Vision",
    code: "UAV-03",
    designation: "Video & object analysis",
    assembledPos: [1.45, 0.08, 0.15],
    activePos: [3.45, 0.42, 0.85],
    phaseOffset: 2.6,
    yawBias: -0.24,
  },
  {
    id: "ATLAS",
    label: "Atlas",
    code: "UAV-04",
    designation: "Geospatial intelligence",
    assembledPos: [-2.55, -0.22, -0.65],
    activePos: [-2.15, -0.85, 2.05],
    phaseOffset: 3.9,
    yawBias: 0.16,
  },
  {
    id: "INTEL",
    label: "Intel",
    code: "UAV-05",
    designation: "Operational intelligence",
    assembledPos: [2.55, -0.22, -0.65],
    activePos: [2.15, -0.85, 2.05],
    phaseOffset: 5.1,
    yawBias: -0.16,
  },
] as const;

export const DRONE_BY_ID: Record<DroneId, DroneDefinition> = {
  COMMAND: DRONE_DEFINITIONS[0],
  FLEET: DRONE_DEFINITIONS[1],
  VISION: DRONE_DEFINITIONS[2],
  ATLAS: DRONE_DEFINITIONS[3],
  INTEL: DRONE_DEFINITIONS[4],
};

export const OVERVIEW_DESCRIPTION = "Swarm overview";
