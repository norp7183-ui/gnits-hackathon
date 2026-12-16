/**
 * Geodesic calculations mirroring AURORA backend `src/geo/utils.py`.
 * Coordinates follow GeoJSON `[lon, lat]` order unless noted.
 */

const EARTH_RADIUS_KM = 6371.0088;

export type LonLat = [number, number];

export interface PolygonValidationResult {
  valid: boolean;
  reason: string | null;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function isValidCoordinate(coord: LonLat): boolean {
  if (!Array.isArray(coord) || coord.length !== 2) return false;
  const [lon, lat] = coord;
  return (
    typeof lon === "number" &&
    typeof lat === "number" &&
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= -180 &&
    lon <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

export function haversineKm(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number
): number {
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const dPhi = toRadians(lat2 - lat1);
  const dLambda = toRadians(lon2 - lon1);

  const a =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

function closeLoop(coords: readonly LonLat[]): LonLat[] {
  if (coords.length === 0) return [];
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (
    Math.abs(first[0] - last[0]) <= 1e-9 &&
    Math.abs(first[1] - last[1]) <= 1e-9
  ) {
    return [...coords];
  }
  return [...coords, [first[0], first[1]]];
}

export function crossesAntimeridian(coords: readonly LonLat[]): boolean {
  if (coords.length < 2) return false;
  const pts = closeLoop(coords);
  for (let i = 0; i < pts.length - 1; i++) {
    if (Math.abs(pts[i + 1][0] - pts[i][0]) > 180) {
      return true;
    }
  }
  return false;
}

export function hasDuplicateConsecutiveVertices(
  coords: readonly LonLat[]
): boolean {
  if (coords.length < 2) return false;
  for (let i = 0; i < coords.length - 1; i++) {
    const [lon1, lat1] = coords[i];
    const [lon2, lat2] = coords[i + 1];
    // Allow explicit closing vertex only at the final index
    const isClosingPoint =
      i === coords.length - 2 &&
      Math.abs(lon2 - coords[0][0]) <= 1e-9 &&
      Math.abs(lat2 - coords[0][1]) <= 1e-9;
    if (
      !isClosingPoint &&
      Math.abs(lon2 - lon1) <= 1e-9 &&
      Math.abs(lat2 - lat1) <= 1e-9
    ) {
      return true;
    }
  }
  return false;
}

export function perimeterKm(coords: readonly LonLat[]): number {
  if (coords.length < 2) return 0;
  const pts = closeLoop(coords);
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    total += haversineKm(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
  }
  return total;
}

export function areaKm2(coords: readonly LonLat[]): number {
  if (coords.length < 3) return 0;
  const pts = closeLoop(coords);
  if (pts.length < 4) return 0;

  const distinctPts = pts.slice(0, -1);
  const avgLat =
    distinctPts.reduce((sum, p) => sum + p[1], 0) / distinctPts.length;
  const mPerDegLat = 111_320.0;
  const mPerDegLon =
    (40_075_000.0 * Math.cos(toRadians(avgLat))) / 360.0;

  const xs = pts.map((p) => p[0] * mPerDegLon);
  const ys = pts.map((p) => p[1] * mPerDegLat);

  let area = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    area += xs[i] * ys[i + 1] - xs[i + 1] * ys[i];
  }
  return Math.abs(area) / 2.0 / 1_000_000.0;
}

export function centroid(coords: readonly LonLat[]): LonLat {
  if (coords.length === 0) return [0, 0];
  const first = coords[0];
  const last = coords[coords.length - 1];
  const pts =
    coords.length > 1 &&
    Math.abs(first[0] - last[0]) <= 1e-9 &&
    Math.abs(first[1] - last[1]) <= 1e-9
      ? coords.slice(0, -1)
      : coords;
  const lon = pts.reduce((sum, p) => sum + p[0], 0) / pts.length;
  const lat = pts.reduce((sum, p) => sum + p[1], 0) / pts.length;
  return [lon, lat];
}

export function boundingBox(
  coords: readonly LonLat[]
): [number, number, number, number] {
  if (coords.length === 0) return [0, 0, 0, 0];
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of coords) {
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLon, minLat, maxLon, maxLat];
}

export function vertexCount(coords: readonly LonLat[]): number {
  if (coords.length === 0) return 0;
  const first = coords[0];
  const last = coords[coords.length - 1];
  return coords.length > 1 &&
    Math.abs(first[0] - last[0]) <= 1e-9 &&
    Math.abs(first[1] - last[1]) <= 1e-9
    ? coords.length - 1
    : coords.length;
}

function segmentsIntersect(
  a1: LonLat,
  a2: LonLat,
  b1: LonLat,
  b2: LonLat
): boolean {
  const orient = (p: LonLat, q: LonLat, r: LonLat) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);

  const o1 = orient(a1, a2, b1);
  const o2 = orient(a1, a2, b2);
  const o3 = orient(b1, b2, a1);
  const o4 = orient(b1, b2, a2);

  if (o1 === 0 && o2 === 0 && o3 === 0 && o4 === 0) {
    return false;
  }
  return o1 * o2 < 0 && o3 * o4 < 0;
}

export function isSelfIntersecting(coords: readonly LonLat[]): boolean {
  if (coords.length < 4) return false;
  const pts = closeLoop(coords);
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsIntersect(pts[i], pts[i + 1], pts[j], pts[j + 1])) {
        return true;
      }
    }
  }
  return false;
}

export function validatePolygonCoords(
  coords: readonly LonLat[]
): PolygonValidationResult {
  if (!Array.isArray(coords) || coords.length === 0) {
    return { valid: false, reason: "No vertices defined." };
  }

  for (const pt of coords) {
    if (!isValidCoordinate(pt)) {
      return {
        valid: false,
        reason: "Coordinate out of WGS-84 bounds (lon [-180,180], lat [-90,90]).",
      };
    }
  }

  if (hasDuplicateConsecutiveVertices(coords)) {
    return {
      valid: false,
      reason: "Duplicate consecutive vertex detected.",
    };
  }

  if (vertexCount(coords) < 3) {
    return {
      valid: false,
      reason: "At least 3 distinct vertices are required to form a search area.",
    };
  }

  if (crossesAntimeridian(coords)) {
    return {
      valid: false,
      reason:
        "Polygon crosses the antimeridian (±180° longitude); planar geodesic calculation is unsupported.",
    };
  }

  if (isSelfIntersecting(coords)) {
    return {
      valid: false,
      reason: "Polygon edges cannot self-intersect.",
    };
  }

  if (areaKm2(coords) <= 1e-10) {
    return {
      valid: false,
      reason: "Polygon has zero enclosed area (collinear vertices).",
    };
  }

  return { valid: true, reason: null };
}

export function toGeoJsonPolygon(coords: readonly LonLat[]) {
  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "Polygon" as const,
      coordinates: [closeLoop(coords)],
    },
  };
}

/**
 * Build a GeoJSON Polygon geometry (unwrapped, closed WGS-84 ring) matching
 * GIS extension `AreaCreate` / `AreaPatch` contracts.
 */
export function toGisPolygonGeometry(coords: readonly LonLat[]) {
  return {
    type: "Polygon" as const,
    coordinates: [closeLoop(coords)],
  };
}

/**
 * Explicit adapter converting GeoJSON `[lon, lat]` vertices to Leaflet `[lat, lon]` order.
 */
export function toLeafletLatLngs(
  coords: readonly LonLat[]
): Array<[number, number]> {
  return coords.filter(isValidCoordinate).map(([lon, lat]) => [lat, lon]);
}

/**
 * Extract open `[lon, lat][]` vertices from a GeoJSON Polygon Feature or Geometry.
 * Rejects unsupported geometry types or invalid coordinates without mutating input.
 */
export function extractPolygonVertices(
  searchArea:
    | {
        type?: string;
        geometry?: { type?: string; coordinates?: unknown };
        coordinates?: unknown;
      }
    | null
    | undefined
): LonLat[] {
  if (!searchArea || typeof searchArea !== "object") return [];

  let ring: unknown;
  if (searchArea.type === "Feature") {
    if (searchArea.geometry?.type !== "Polygon") return [];
    ring = Array.isArray(searchArea.geometry.coordinates)
      ? searchArea.geometry.coordinates[0]
      : undefined;
  } else if (searchArea.type === "Polygon") {
    ring = Array.isArray(searchArea.coordinates)
      ? searchArea.coordinates[0]
      : undefined;
  } else {
    return [];
  }

  if (!Array.isArray(ring) || ring.length === 0) return [];

  const parsed: LonLat[] = [];
  for (const pt of ring) {
    if (
      !Array.isArray(pt) ||
      pt.length < 2 ||
      typeof pt[0] !== "number" ||
      typeof pt[1] !== "number"
    ) {
      return [];
    }
    const candidate: LonLat = [pt[0], pt[1]];
    if (!isValidCoordinate(candidate)) {
      return [];
    }
    parsed.push(candidate);
  }

  if (parsed.length >= 2) {
    const first = parsed[0];
    const last = parsed[parsed.length - 1];
    if (
      Math.abs(first[0] - last[0]) <= 1e-9 &&
      Math.abs(first[1] - last[1]) <= 1e-9
    ) {
      return parsed.slice(0, -1);
    }
  }
  return parsed;
}
