"use client";

import { useEffect, useRef, useState } from "react";
import { TRIPOLI_CENTER } from "@/data/tripoli-seed";
import type { TripoliMapProps } from "./TripoliLeafletMap";

declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    google?: any;
  }
}

interface GoogleMapsViewProps extends TripoliMapProps {
  apiKey: string;
}

const INCIDENT_META = {
  road_closure: { color: "#dc2626", label: "إغلاق طريق" },
  traffic_jam: { color: "#f97316", label: "ازدحام مروري" },
  accident: { color: "#ef4444", label: "حادث مروري" },
  checkpoint: { color: "#2563eb", label: "نقطة تفتيش" },
  pothole: { color: "#ca8a04", label: "حفرة" },
} as const;

export default function GoogleMapsView({
  apiKey,
  incidents,
  routes = [],
  selectedRouteId,
  showTraffic = true,
  mapStyle = "streets",
  focusLocation = null,
  userLocation = null,
  heightClass = "h-full min-h-[380px]",
  onSelectIncident,
  onMapClick,
}: GoogleMapsViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const trafficLayerRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const overlaysRef = useRef<any[]>([]);
  const [sdkReady, setSdkReady] = useState(false);
  const [sdkError, setSdkError] = useState<string | null>(null);

  // Load Google Maps JS SDK once
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.google?.maps) {
      setSdkReady(true);
      return;
    }

    const scriptId = "google-maps-sdk-script";
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => setSdkReady(true));
      return;
    }

    const script = document.createElement("script");
    script.id = scriptId;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&language=ar&region=LY`;
    script.async = true;
    script.defer = true;
    script.onload = () => setSdkReady(true);
    script.onerror = () =>
      setSdkError("تعذر تحميل خرائط Google Maps — تحقق من صحة مفتاح API أو الاتصال بالإنترنت.");
    document.head.appendChild(script);
  }, [apiKey]);

  // Initialize Google Map + TrafficLayer
  useEffect(() => {
    if (!sdkReady || !containerRef.current || mapRef.current || !window.google?.maps) return;
    const gm = window.google.maps;

    const map = new gm.Map(containerRef.current, {
      center: TRIPOLI_CENTER,
      zoom: 13,
      mapTypeId: mapStyle === "satellite" ? "hybrid" : "roadmap",
      gestureHandling: "greedy",
      fullscreenControl: false,
      streetViewControl: false,
      mapTypeControl: false,
    });

    const trafficLayer = new gm.TrafficLayer();
    if (showTraffic) {
      trafficLayer.setMap(map);
    }

    mapRef.current = map;
    trafficLayerRef.current = trafficLayer;

    return () => {
      trafficLayer.setMap(null);
      mapRef.current = null;
      trafficLayerRef.current = null;
    };
  }, [sdkReady]);

  // Toggle mapTypeId & TrafficLayer
  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setMapTypeId(mapStyle === "satellite" ? "hybrid" : "roadmap");
  }, [mapStyle]);

  useEffect(() => {
    if (!trafficLayerRef.current || !mapRef.current) return;
    trafficLayerRef.current.setMap(showTraffic ? mapRef.current : null);
  }, [showTraffic]);

  // Pan/zoom on focusLocation
  useEffect(() => {
    if (!mapRef.current || !focusLocation) return;
    mapRef.current.panTo(focusLocation);
    mapRef.current.setZoom(14);
  }, [focusLocation]);

  // Click handler for manual location pinning
  useEffect(() => {
    if (!mapRef.current || !onMapClick || !window.google?.maps) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const listener = mapRef.current.addListener("click", (e: any) => {
      if (e.latLng) {
        onMapClick({ lat: e.latLng.lat(), lng: e.latLng.lng() });
      }
    });
    return () => {
      window.google?.maps?.event?.removeListener(listener);
    };
  }, [onMapClick, sdkReady]);

  // Render routes, incidents, and user location
  useEffect(() => {
    if (!sdkReady || !mapRef.current || !window.google?.maps) return;
    const gm = window.google.maps;
    const map = mapRef.current;

    for (const ov of overlaysRef.current) {
      ov.setMap(null);
    }
    overlaysRef.current = [];

    for (const route of routes) {
      const isSelected = route.id === selectedRouteId;
      const line = new gm.Polyline({
        path: route.geometry,
        strokeColor: isSelected ? "#1a73e8" : "#64748b",
        strokeOpacity: isSelected ? 0.95 : 0.55,
        strokeWeight: isSelected ? 6 : 4,
        map,
      });
      overlaysRef.current.push(line);
    }

    for (const inc of incidents) {
      if (inc.status === "resolved") continue;
      const meta = INCIDENT_META[inc.type];
      const marker = new gm.Marker({
        position: inc.location,
        map,
        title: `${meta.label}: ${inc.titleAr}`,
        icon: {
          path: gm.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: meta.color,
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 2.5,
        },
      });
      if (onSelectIncident) {
        marker.addListener("click", () => onSelectIncident(inc));
      }
      overlaysRef.current.push(marker);
    }

    if (userLocation) {
      const userDot = new gm.Marker({
        position: userLocation,
        map,
        title: "موقعك الحالي",
        icon: {
          path: gm.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: "#1a73e8",
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 3,
        },
      });
      overlaysRef.current.push(userDot);
    }
  }, [sdkReady, incidents, routes, selectedRouteId, userLocation, onSelectIncident]);

  if (sdkError) {
    return (
      <div className={`flex items-center justify-center bg-slate-900 p-6 text-center text-sm text-amber-300 ${heightClass}`}>
        {sdkError}
      </div>
    );
  }

  return (
    <div className={`relative w-full overflow-hidden ${heightClass}`}>
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
