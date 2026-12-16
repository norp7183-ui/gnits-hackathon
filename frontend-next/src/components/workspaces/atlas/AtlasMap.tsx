"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import L from "leaflet";
import type {
  DetectionRecord,
  GisReviewArea,
  SimulatedDrone,
} from "@/lib/api/types";
import {
  extractPolygonVertices,
  toLeafletLatLngs,
  type LonLat,
} from "@/lib/geo/geodesic";

interface AtlasMapProps {
  centerLat: number;
  centerLon: number;
  drawingMode: boolean;
  polygonCoords: LonLat[];
  savedPolygonCoords?: LonLat[];
  reviewAreas?: GisReviewArea[];
  selectedReviewAreaId?: string | null;
  drones: SimulatedDrone[];
  detections: DetectionRecord[];
  showSectorLayer?: boolean;
  showPolygonLayer?: boolean;
  showReviewAreasLayer?: boolean;
  recenterSignal?: number;
  fitBoundsSignal?: number;
  fitMissionKey?: string | null;
  onAddVertex: (coord: LonLat) => void;
  onSelectReviewArea?: (areaId: string) => void;
  onCursorMove?: (coord: LonLat | null) => void;
}

export function AtlasMap({
  centerLat,
  centerLon,
  drawingMode,
  polygonCoords,
  savedPolygonCoords = [],
  reviewAreas = [],
  selectedReviewAreaId = null,
  drones,
  detections,
  showSectorLayer = true,
  showPolygonLayer = true,
  showReviewAreasLayer = true,
  recenterSignal = 0,
  fitBoundsSignal = 0,
  fitMissionKey = null,
  onAddVertex,
  onSelectReviewArea,
  onCursorMove,
}: AtlasMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const drawingModeRef = useRef(drawingMode);
  const onAddVertexRef = useRef(onAddVertex);
  const onSelectReviewAreaRef = useRef(onSelectReviewArea);
  const onCursorMoveRef = useRef(onCursorMove);

  drawingModeRef.current = drawingMode;
  onAddVertexRef.current = onAddVertex;
  onSelectReviewAreaRef.current = onSelectReviewArea;
  onCursorMoveRef.current = onCursorMove;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [centerLat, centerLon],
      zoom: 14,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const overlay = L.layerGroup().addTo(map);
    overlayLayerRef.current = overlay;
    mapRef.current = map;

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (!drawingModeRef.current) return;
      onAddVertexRef.current([
        Number(e.latlng.lng.toFixed(6)),
        Number(e.latlng.lat.toFixed(6)),
      ]);
    });

    map.on("mousemove", (e: L.LeafletMouseEvent) => {
      onCursorMoveRef.current?.([
        Number(e.latlng.lng.toFixed(5)),
        Number(e.latlng.lat.toFixed(5)),
      ]);
    });

    map.on("mouseout", () => {
      onCursorMoveRef.current?.(null);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      overlayLayerRef.current = null;
    };
  }, [centerLat, centerLon]);

  // Update center when backend map_center changes or explicit Recenter requested
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([centerLat, centerLon], recenterSignal > 0 ? 14 : map.getZoom(), {
      animate: recenterSignal > 0,
    });
  }, [centerLat, centerLon, recenterSignal]);

  // Fit bounds when mission changes or explicit Fit action is triggered (when valid geo geometry exists)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!fitMissionKey && fitBoundsSignal === 0) return;

    const latLngPoints: Array<[number, number]> = [];
    if (savedPolygonCoords.length >= 3) {
      latLngPoints.push(...toLeafletLatLngs(savedPolygonCoords));
    }
    for (const area of reviewAreas) {
      const verts = extractPolygonVertices(area.geometry);
      if (verts.length >= 3) {
        latLngPoints.push(...toLeafletLatLngs(verts));
      }
    }

    if (latLngPoints.length >= 3) {
      const bounds = L.latLngBounds(latLngPoints);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15, animate: false });
      }
    }
  }, [fitMissionKey, fitBoundsSignal, savedPolygonCoords, reviewAreas]);

  // Update cursor hint while drawing
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = drawingMode ? "crosshair" : "";
  }, [drawingMode]);

  // Re-render markers, mission boundary, draft polygon, and environmental review areas
  useEffect(() => {
    const overlay = overlayLayerRef.current;
    if (!overlay) return;
    overlay.clearLayers();

    if (showSectorLayer) {
      L.circleMarker([centerLat, centerLon], {
        radius: 5,
        color: "#3894ff",
        weight: 1.5,
        fillColor: "#3894ff",
        fillOpacity: 0.35,
      })
        .bindTooltip(`SECTOR (${centerLat.toFixed(4)}, ${centerLon.toFixed(4)})`)
        .addTo(overlay);
    }

    // Real backend drone markers (only if backend returned coordinates)
    for (const d of drones) {
      const lat = typeof d.lat === "number" ? d.lat : null;
      const lon = typeof d.lon === "number" ? d.lon : null;
      if (lat !== null && lon !== null) {
        L.circleMarker([lat, lon], {
          radius: 6,
          color: "#60a5fa",
          weight: 2,
          fillColor: "#2d8cff",
          fillOpacity: 0.85,
        })
          .bindTooltip(`[SIM] ${d.id}`)
          .addTo(overlay);
      }
    }

    // Real backend detection markers (only if backend returned coordinates)
    for (const det of detections) {
      const lat = typeof det.lat === "number" ? det.lat : null;
      const lon = typeof det.lon === "number" ? det.lon : null;
      if (lat !== null && lon !== null) {
        L.circleMarker([lat, lon], {
          radius: 5,
          color: "#f59e0b",
          weight: 2,
          fillColor: "#f59e0b",
          fillOpacity: 0.75,
        })
          .bindTooltip(String(det.class_name ?? "Detection"))
          .addTo(overlay);
      }
    }

    // Persisted Mission Geographic Boundary (WGS-84)
    if (showPolygonLayer && savedPolygonCoords.length >= 3) {
      const savedLatLngs = toLeafletLatLngs(savedPolygonCoords);
      if (savedLatLngs.length >= 3) {
        L.polygon(savedLatLngs, {
          color: "#d4d9e3",
          weight: 2,
          dashArray: "6 4",
          fillColor: "#9aa4b5",
          fillOpacity: 0.08,
        })
          .bindTooltip("Persisted Mission Boundary (WGS-84)")
          .addTo(overlay);
      }
    }

    // Environmental Review Areas (backend GIS resources, WGS-84)
    if (showReviewAreasLayer) {
      for (const area of reviewAreas) {
        const verts = extractPolygonVertices(area.geometry);
        const areaLatLngs = toLeafletLatLngs(verts);
        if (areaLatLngs.length < 3) continue;

        const isSelected = area.id === selectedReviewAreaId;
        const color = isSelected
          ? "#3894ff"
          : area.boundary_stale
            ? "#e5a93c"
            : "#d99b43";

        const poly = L.polygon(areaLatLngs, {
          color,
          weight: isSelected ? 3 : 2,
          dashArray: area.boundary_stale && !isSelected ? "4 4" : undefined,
          fillColor: color,
          fillOpacity: isSelected ? 0.24 : 0.13,
        });

        poly.bindTooltip(
          `${area.name} · rev ${area.revision}${area.boundary_stale ? " (stale)" : ""}`,
          { sticky: true }
        );

        poly.on("click", (ev) => {
          if (drawingModeRef.current) return;
          L.DomEvent.stopPropagation(ev);
          onSelectReviewAreaRef.current?.(area.id);
        });

        poly.addTo(overlay);
      }
    }

    // Local Draft Polygon
    if (showPolygonLayer) {
      if (polygonCoords.length >= 3) {
        const latLngs = toLeafletLatLngs(polygonCoords);
        L.polygon(latLngs, {
          color: "#3894ff",
          weight: 2,
          fillColor: "#3894ff",
          fillOpacity: 0.16,
        }).addTo(overlay);
      } else if (polygonCoords.length === 2) {
        const latLngs = toLeafletLatLngs(polygonCoords);
        L.polyline(latLngs, {
          color: "#3894ff",
          weight: 2,
          dashArray: "4 4",
        }).addTo(overlay);
      }

      polygonCoords.forEach(([lon, lat], index) => {
        L.circleMarker([lat, lon], {
          radius: 4.5,
          color: "#e6f0ff",
          weight: 1.5,
          fillColor: "#3894ff",
          fillOpacity: 1,
        })
          .bindTooltip(`Draft P${index + 1} (${lat.toFixed(4)}, ${lon.toFixed(4)})`)
          .addTo(overlay);
      });
    }
  }, [
    centerLat,
    centerLon,
    detections,
    drones,
    polygonCoords,
    reviewAreas,
    savedPolygonCoords,
    selectedReviewAreaId,
    showPolygonLayer,
    showReviewAreasLayer,
    showSectorLayer,
  ]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Geospatial sector map"
      className="aurora-leaflet-map h-[240px] w-full border border-[var(--aurora-border-hairline)] bg-[#04060a] sm:h-[315px] lg:h-[420px]"
    />
  );
}
