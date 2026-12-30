"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { TRIPOLI_CENTER, TRIPOLI_LANDMARKS } from "@/data/tripoli-seed";
import { getActiveMapProvider } from "@/lib/map/map-provider";
import { snapWaypointsToRoads } from "@/lib/map/osrm-snap";
import type {
  LatLng,
  RoadSegment,
  RouteOption,
  TrafficIncident,
  TrafficRecommendation,
} from "@/types/traffic";

export interface TripoliMapProps {
  segments: RoadSegment[];
  incidents: TrafficIncident[];
  routes?: RouteOption[];
  selectedRouteId?: string;
  recommendations?: TrafficRecommendation[];
  showHeatmap?: boolean;
  showTraffic?: boolean;
  mapStyle?: "streets" | "satellite";
  focusLocation?: LatLng | null;
  userLocation?: LatLng | null;
  heightClass?: string;
  onSelectIncident?: (incident: TrafficIncident) => void;
  onSelectRoute?: (routeId: string) => void;
  onMapClick?: (location: LatLng) => void;
}

const CONGESTION_COLOR: Record<RoadSegment["congestion"], string> = {
  free: "#0f9d58",     // Google Maps Green
  moderate: "#f4b400", // Google Maps Amber/Orange
  heavy: "#d93025",    // Google Maps Red
  blocked: "#7f0000",  // Dark Maroon (Closed/Standstill)
};

const INCIDENT_META: Record<TrafficIncident["type"], { color: string; label: string }> = {
  road_closure: { color: "#dc2626", label: "إغلاق طريق" },
  traffic_jam: { color: "#f97316", label: "ازدحام مروري" },
  accident: { color: "#ef4444", label: "حادث مروري" },
  checkpoint: { color: "#2563eb", label: "نقطة تفتيش" },
  pothole: { color: "#ca8a04", label: "حفرة" },
};

export default function TripoliLeafletMap({
  segments,
  incidents,
  routes = [],
  selectedRouteId,
  recommendations = [],
  showHeatmap = false,
  showTraffic = true,
  mapStyle = "streets",
  focusLocation = null,
  userLocation = null,
  heightClass = "h-full min-h-[380px]",
  onSelectIncident,
  onSelectRoute,
  onMapClick,
}: TripoliMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const [snappedGeometries, setSnappedGeometries] = useState<Record<string, LatLng[]>>({});

  const providerConfig = useMemo(() => getActiveMapProvider().getConfig(), []);

  // Snap road segments & candidate routes to real Tripoli streets via OSRM
  useEffect(() => {
    let cancelled = false;

    async function snapAll() {
      const updates: Record<string, LatLng[]> = {};
      await Promise.all(
        segments.map(async (seg) => {
          if (snappedGeometries[seg.id]) return;
          const snapped = await snapWaypointsToRoads(`seg:${seg.id}`, seg.coordinates);
          updates[seg.id] = snapped;
        })
      );
      await Promise.all(
        routes.map(async (route) => {
          const key = `route:${route.id}:${route.geometry[0]?.lat.toFixed(3)}:${route.geometry[route.geometry.length - 1]?.lat.toFixed(3)}`;
          if (snappedGeometries[key]) return;
          const snapped = await snapWaypointsToRoads(key, [
            route.geometry[0],
            route.geometry[route.geometry.length - 1],
          ]);
          updates[key] = snapped;
        })
      );

      if (!cancelled && Object.keys(updates).length > 0) {
        setSnappedGeometries((prev) => ({ ...prev, ...updates }));
      }
    }

    snapAll();
    return () => {
      cancelled = true;
    };
  }, [segments, routes]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [TRIPOLI_CENTER.lat, TRIPOLI_CENTER.lng],
      zoom: 13,
      zoomControl: false,
    });

    L.control.zoom({ position: "bottomleft" }).addTo(map);

    const tileLayer = L.tileLayer(providerConfig.tileUrl, {
      attribution: providerConfig.attribution,
      maxZoom: 19,
    }).addTo(map);
    tileLayerRef.current = tileLayer;

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layersRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      layersRef.current = null;
    };
  }, [providerConfig]);

  // Handle map click for manual location pinning
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onMapClick) return;
    const handler = (e: L.LeafletMouseEvent) => {
      onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
    };
    map.on("click", handler);
    return () => {
      map.off("click", handler);
    };
  }, [onMapClick]);

  // Switch between OpenStreetMap Streets & Esri World Imagery Satellite (both keyless)
  useEffect(() => {
    if (!tileLayerRef.current) return;
    const url =
      mapStyle === "satellite"
        ? "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        : providerConfig.tileUrl;
    tileLayerRef.current.setUrl(url);
  }, [mapStyle, providerConfig.tileUrl]);

  // Smooth flyTo when user searches or selects a location (Google Maps feel)
  useEffect(() => {
    if (!mapRef.current || !focusLocation) return;
    mapRef.current.flyTo([focusLocation.lat, focusLocation.lng], 14, {
      duration: 0.8,
    });
  }, [focusLocation]);

  // Redraw traffic segments, routes, heatmap, and incident pins
  useEffect(() => {
    const group = layersRef.current;
    if (!group) return;
    group.clearLayers();

    // 1. Heatmap circles (Traffic Police mode)
    if (showHeatmap) {
      for (const seg of segments) {
        if (seg.congestion === "free") continue;
        const mid = seg.coordinates[Math.floor(seg.coordinates.length / 2)];
        const isHot = seg.congestion === "heavy" || seg.congestion === "blocked";
        L.circle([mid.lat, mid.lng], {
          radius: isHot ? 900 : 600,
          color: "transparent",
          fillColor: isHot ? "#ef4444" : "#f59e0b",
          fillOpacity: isHot ? 0.35 : 0.25,
        }).addTo(group);
      }
    }

    // 2. Road traffic segments (Google Maps-style colored traffic lines snapped to streets)
    if (showTraffic) {
      for (const seg of segments) {
        const coords = snappedGeometries[seg.id] ?? seg.coordinates;
        const latlngs = coords.map((c) => [c.lat, c.lng] as [number, number]);

        // Subtle thin white casing so Google Maps traffic colors stay crisp without hiding street names
        L.polyline(latlngs, {
          color: "#ffffff",
          weight: seg.isClosed ? 6 : 5.5,
          opacity: 0.5,
        }).addTo(group);

        L.polyline(latlngs, {
          color: CONGESTION_COLOR[seg.congestion],
          weight: seg.isClosed ? 4 : 3.5,
          opacity: 0.94,
          dashArray: seg.isClosed ? "7 5" : undefined,
        })
          .bindPopup(
            `<div dir="rtl" style="font-family:sans-serif">
              <strong>${seg.nameAr}</strong><br/>
              السرعة الحالية: ${seg.currentSpeedKmh} كم/س
            </div>`
          )
          .addTo(group);
      }
    }

    // 3. Alternative routes first, then selected route on top (Google Maps blue with casing)
    const sortedRoutes = [...routes].sort((a, b) =>
      a.id === selectedRouteId ? 1 : b.id === selectedRouteId ? -1 : 0
    );

    for (const route of sortedRoutes) {
      const isSelected = route.id === selectedRouteId;
      const routeKey = `route:${route.id}:${route.geometry[0]?.lat.toFixed(3)}:${route.geometry[route.geometry.length - 1]?.lat.toFixed(3)}`;
      const coords = snappedGeometries[routeKey] ?? route.geometry;
      const latlngs = coords.map((c) => [c.lat, c.lng] as [number, number]);

      if (isSelected) {
        // White outer casing
        L.polyline(latlngs, {
          color: "#ffffff",
          weight: 9,
          opacity: 0.95,
        }).addTo(group);
      }

      const line = L.polyline(latlngs, {
        color: isSelected ? "#1a73e8" : "#64748b",
        weight: isSelected ? 6 : 4,
        opacity: isSelected ? 0.95 : 0.6,
        dashArray: isSelected ? undefined : "6 6",
      }).addTo(group);

      if (onSelectRoute) {
        line.on("click", () => onSelectRoute(route.id));
      }
    }

    // 4. AI Recommendation rings
    for (const rec of recommendations) {
      if (rec.state === "dismissed") continue;
      L.circleMarker([rec.location.lat, rec.location.lng], {
        radius: 14,
        color: rec.state === "approved" ? "#10b981" : "#9333ea",
        weight: 3,
        fillOpacity: 0.15,
      })
        .bindPopup(`<div dir="rtl"><strong>${rec.titleAr}</strong><br/>${rec.rationaleAr}</div>`)
        .addTo(group);
    }

    // 5. Landmark subtle dots
    for (const lm of TRIPOLI_LANDMARKS) {
      L.circleMarker([lm.location.lat, lm.location.lng], {
        radius: 4,
        color: "#1e293b",
        weight: 1.5,
        fillColor: "#ffffff",
        fillOpacity: 1,
      })
        .bindTooltip(lm.nameAr, { direction: "top", offset: [0, -4] })
        .addTo(group);
    }

    // 6. Active Incident Pins
    for (const inc of incidents) {
      if (inc.status === "resolved") continue;
      const meta = INCIDENT_META[inc.type];
      const marker = L.circleMarker([inc.location.lat, inc.location.lng], {
        radius: 9,
        color: "#ffffff",
        weight: 2.5,
        fillColor: meta.color,
        fillOpacity: 1,
      })
        .bindPopup(
          `<div dir="rtl" style="font-family:sans-serif;min-width:160px">
            <span style="color:${meta.color};font-weight:bold">${meta.label}</span><br/>
            <strong>${inc.titleAr}</strong><br/>
            <small>${inc.roadNameAr}</small>
          </div>`
        )
        .addTo(group);

      if (onSelectIncident) {
        marker.on("click", () => onSelectIncident(inc));
      }
    }

    // 7. User's live GPS location (Google Maps blue dot + accuracy halo)
    if (userLocation) {
      L.circle([userLocation.lat, userLocation.lng], {
        radius: 180,
        color: "#1a73e8",
        weight: 1,
        fillColor: "#1a73e8",
        fillOpacity: 0.15,
      }).addTo(group);

      L.circleMarker([userLocation.lat, userLocation.lng], {
        radius: 8,
        color: "#ffffff",
        weight: 3,
        fillColor: "#1a73e8",
        fillOpacity: 1,
      })
        .bindTooltip("موقعك الحالي", { direction: "top", offset: [0, -6] })
        .addTo(group);
    }
  }, [segments, incidents, routes, selectedRouteId, recommendations, showHeatmap, showTraffic, snappedGeometries, userLocation, onSelectIncident, onSelectRoute]);

  return (
    <div className={`relative w-full overflow-hidden ${heightClass}`}>
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
