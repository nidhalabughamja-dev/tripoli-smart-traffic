"use client";

import { useEffect, useState } from "react";
import { loadOfflineCache, saveOfflineCache } from "@/lib/cache/offline-cache";
import type {
  RoadSegment,
  TrafficIncident,
  TrafficRecommendation,
} from "@/types/traffic";

interface StreamState {
  incidents: TrafficIncident[];
  segments: RoadSegment[];
  recommendations: TrafficRecommendation[];
  connected: boolean;
  offlineFallback: boolean;
}

const CACHE_KEY = "live_snapshot";

export function useTrafficStream() {
  const [state, setState] = useState<StreamState>(() => {
    const cached = loadOfflineCache<{
      incidents: TrafficIncident[];
      segments: RoadSegment[];
      recommendations: TrafficRecommendation[];
    }>(CACHE_KEY);

    return {
      incidents: cached?.incidents ?? [],
      segments: cached?.segments ?? [],
      recommendations: cached?.recommendations ?? [],
      connected: false,
      offlineFallback: Boolean(cached),
    };
  });

  useEffect(() => {
    const source = new EventSource("/api/v1/stream");

    const persist = (next: {
      incidents: TrafficIncident[];
      segments: RoadSegment[];
      recommendations: TrafficRecommendation[];
    }) => {
      saveOfflineCache(CACHE_KEY, next);
    };

    source.addEventListener("snapshot", (e) => {
      const data = JSON.parse((e as MessageEvent).data) as {
        incidents: TrafficIncident[];
        segments: RoadSegment[];
        recommendations: TrafficRecommendation[];
      };
      persist(data);
      setState({
        ...data,
        connected: true,
        offlineFallback: false,
      });
    });

    source.addEventListener("incident_created", (e) => {
      const incident = JSON.parse((e as MessageEvent).data) as TrafficIncident;
      setState((prev) => {
        const incidents = [incident, ...prev.incidents.filter((i) => i.id !== incident.id)];
        persist({ incidents, segments: prev.segments, recommendations: prev.recommendations });
        return { ...prev, incidents };
      });
    });

    source.addEventListener("incident_updated", (e) => {
      const updated = JSON.parse((e as MessageEvent).data) as TrafficIncident;
      setState((prev) => {
        const incidents = prev.incidents.map((i) => (i.id === updated.id ? updated : i));
        persist({ incidents, segments: prev.segments, recommendations: prev.recommendations });
        return { ...prev, incidents };
      });
    });

    source.addEventListener("segment_updated", (e) => {
      const updated = JSON.parse((e as MessageEvent).data) as RoadSegment;
      setState((prev) => {
        const segments = prev.segments.map((s) => (s.id === updated.id ? updated : s));
        persist({ incidents: prev.incidents, segments, recommendations: prev.recommendations });
        return { ...prev, segments };
      });
    });

    source.addEventListener("recommendation_updated", (e) => {
      const updated = JSON.parse((e as MessageEvent).data) as TrafficRecommendation;
      setState((prev) => {
        const recommendations = prev.recommendations.map((r) =>
          r.id === updated.id ? updated : r
        );
        persist({ incidents: prev.incidents, segments: prev.segments, recommendations });
        return { ...prev, recommendations };
      });
    });

    source.onerror = () => {
      setState((prev) => ({ ...prev, connected: false }));
    };

    return () => {
      source.close();
    };
  }, []);

  return state;
}
