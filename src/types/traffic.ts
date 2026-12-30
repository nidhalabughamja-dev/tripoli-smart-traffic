export type MapProviderType = "osm" | "mapbox" | "google";

export interface LatLng {
  lat: number;
  lng: number;
}

export type IncidentType =
  | "traffic_jam"
  | "road_closure"
  | "checkpoint"
  | "pothole"
  | "accident";

export type IncidentSeverity = "low" | "medium" | "high" | "critical";

export type IncidentStatus = "active" | "verified" | "resolved";

export interface TrafficIncident {
  id: string;
  type: IncidentType;
  severity: IncidentSeverity;
  status: IncidentStatus;
  titleAr: string;
  descriptionAr: string;
  location: LatLng;
  roadNameAr: string;
  reportedAt: string; // ISO timestamp
  upvotes: number;
  reporterTrustScore?: number;
}

/**
 * Anonymized GPS speed telemetry payload (strictly no PII).
 */
export interface TelemetryPing {
  segmentId: string;
  location: LatLng;
  speedKmh: number;
  timestamp: string;
}

export type CongestionLevel = "free" | "moderate" | "heavy" | "blocked";

export interface RoadSegment {
  id: string;
  nameAr: string;
  coordinates: LatLng[];
  baseSpeedKmh: number;
  currentSpeedKmh: number;
  congestion: CongestionLevel;
  isClosed: boolean;
  peakHourFactor: number; // 0.0 - 1.0 historical peak impact
  lastUpdated: string;
}

export interface RouteOption {
  id: string;
  labelAr: string;
  segments: string[];
  geometry: LatLng[];
  distanceKm: number;
  estimatedMinutes: number;
  congestionScore: number; // 0-100 (lower is better)
  hasClosure: boolean;
  warningsAr: string[];
}

export type RecommendationActionType = "temporary_closure" | "detour" | "signal_timing";

export type RecommendationState = "pending" | "simulated" | "approved" | "dismissed";

export interface TrafficRecommendation {
  id: string;
  intersectionNameAr: string;
  location: LatLng;
  actionType: RecommendationActionType;
  titleAr: string;
  closeTargetAr?: string;
  openTargetAr?: string;
  rationaleAr: string;
  estimatedDelayReductionPct: number;
  affectedSegmentIds: string[];
  state: RecommendationState;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: "approve" | "simulate" | "dismiss" | "resolve_incident";
  targetId: string;
  summaryAr: string;
  timestamp: string;
}

export type StreamEvent =
  | { event: "snapshot"; data: { incidents: TrafficIncident[]; segments: RoadSegment[]; recommendations: TrafficRecommendation[] } }
  | { event: "incident_created"; data: TrafficIncident }
  | { event: "incident_updated"; data: TrafficIncident }
  | { event: "segment_updated"; data: RoadSegment }
  | { event: "recommendation_updated"; data: TrafficRecommendation };
