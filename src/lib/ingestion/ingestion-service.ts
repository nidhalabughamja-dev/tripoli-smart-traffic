import {
  SEED_INCIDENTS,
  SEED_RECOMMENDATIONS,
  SEED_ROAD_SEGMENTS,
} from "@/data/tripoli-seed";
import type {
  AuditLogEntry,
  CongestionLevel,
  IncidentSeverity,
  IncidentType,
  LatLng,
  RecommendationState,
  RoadSegment,
  TelemetryPing,
  TrafficIncident,
  TrafficRecommendation,
} from "@/types/traffic";
import { trafficEventBus } from "./event-bus";

interface TrafficStore {
  incidents: TrafficIncident[];
  segments: RoadSegment[];
  recommendations: TrafficRecommendation[];
  auditLog: AuditLogEntry[];
}

const globalForStore = globalThis as unknown as { __tripoliTrafficStore?: TrafficStore };

function getStore(): TrafficStore {
  if (!globalForStore.__tripoliTrafficStore) {
    globalForStore.__tripoliTrafficStore = {
      incidents: structuredClone(SEED_INCIDENTS),
      segments: structuredClone(SEED_ROAD_SEGMENTS),
      recommendations: structuredClone(SEED_RECOMMENDATIONS),
      auditLog: [
        {
          id: "aud-1",
          actor: "النظام التلقائي",
          action: "simulate",
          targetId: "rec-201",
          summaryAr: "رصد تباطؤ في محور باب بن غشير وتوليد توصية تحويل مبدئية.",
          timestamp: new Date(Date.now() - 4 * 60_000).toISOString(),
        },
      ],
    };
  }
  return globalForStore.__tripoliTrafficStore;
}

export function getSnapshot() {
  const store = getStore();
  return {
    incidents: store.incidents,
    segments: store.segments,
    recommendations: store.recommendations,
    auditLog: store.auditLog,
  };
}

export function ingestIncident(input: {
  type: IncidentType;
  severity?: IncidentSeverity;
  titleAr: string;
  descriptionAr?: string;
  location: LatLng;
  roadNameAr: string;
}): TrafficIncident {
  const store = getStore();
  const severity: IncidentSeverity =
    input.severity ?? (input.type === "road_closure" ? "critical" : input.type === "accident" ? "high" : "medium");

  const incident: TrafficIncident = {
    id: `inc-${Date.now().toString(36)}`,
    type: input.type,
    severity,
    status: "active",
    titleAr: input.titleAr,
    descriptionAr: input.descriptionAr ?? "",
    location: input.location,
    roadNameAr: input.roadNameAr,
    reportedAt: new Date().toISOString(),
    upvotes: 1,
    reporterTrustScore: 85,
  };

  store.incidents = [incident, ...store.incidents];
  trafficEventBus.publish({ event: "incident_created", data: incident });

  // If road closure, reflect immediately on nearest matching segment
  if (input.type === "road_closure") {
    const seg = store.segments.find((s) => s.nameAr.includes(input.roadNameAr) || input.roadNameAr.includes(s.nameAr));
    if (seg) {
      seg.isClosed = true;
      seg.congestion = "blocked";
      seg.currentSpeedKmh = 0;
      seg.lastUpdated = new Date().toISOString();
      trafficEventBus.publish({ event: "segment_updated", data: seg });
    }
  } else if (input.type === "traffic_jam" || input.type === "accident") {
    const seg = store.segments.find((s) => s.nameAr.includes(input.roadNameAr) || input.roadNameAr.includes(s.nameAr));
    if (seg && !seg.isClosed) {
      seg.currentSpeedKmh = Math.min(seg.currentSpeedKmh, 9);
      seg.congestion = "heavy";
      seg.lastUpdated = new Date().toISOString();
      trafficEventBus.publish({ event: "segment_updated", data: { ...seg } });
      generateDynamicRecommendations();
    }
  }

  return incident;
}

/**
 * Ingest anonymized GPS speed telemetry (strictly no PII).
 * Automatically flags slow segments (< 10 km/h).
 */
export function ingestTelemetry(ping: TelemetryPing): RoadSegment | null {
  const store = getStore();
  const seg = store.segments.find((s) => s.id === ping.segmentId);
  if (!seg) return null;

  const speed = Math.max(0, Math.min(140, Math.round(ping.speedKmh)));
  seg.currentSpeedKmh = speed;
  seg.lastUpdated = ping.timestamp || new Date().toISOString();

  if (seg.isClosed || speed === 0) {
    seg.congestion = "blocked";
  } else if (speed < 10) {
    seg.congestion = "heavy";
  } else if (speed < seg.baseSpeedKmh * 0.65) {
    seg.congestion = "moderate";
  } else {
    seg.congestion = "free";
  }

  trafficEventBus.publish({ event: "segment_updated", data: { ...seg } });
  if (speed < 15) {
    generateDynamicRecommendations();
  }
  return seg;
}

export function resolveIncident(incidentId: string, actor = "غرفة العمليات"): TrafficIncident | null {
  const store = getStore();
  const inc = store.incidents.find((i) => i.id === incidentId);
  if (!inc) return null;

  inc.status = "resolved";
  trafficEventBus.publish({ event: "incident_updated", data: { ...inc } });

  store.auditLog.unshift({
    id: `aud-${Date.now().toString(36)}`,
    actor,
    action: "resolve_incident",
    targetId: incidentId,
    summaryAr: `تم إغلاق البلاغ: ${inc.titleAr}`,
    timestamp: new Date().toISOString(),
  });

  return inc;
}

export function updateRecommendationState(
  recId: string,
  state: RecommendationState,
  actor = "ضابط المرور المناوب"
): TrafficRecommendation | null {
  const store = getStore();
  const rec = store.recommendations.find((r) => r.id === recId);
  if (!rec) return null;

  rec.state = state;
  trafficEventBus.publish({ event: "recommendation_updated", data: { ...rec } });

  // When approved, apply traffic relief effect to affected segments in real time
  if (state === "approved") {
    for (const segId of rec.affectedSegmentIds) {
      const seg = store.segments.find((s) => s.id === segId);
      if (seg && !seg.isClosed) {
        seg.currentSpeedKmh = Math.min(seg.baseSpeedKmh, Math.max(28, Math.round(seg.currentSpeedKmh * 1.8)));
        seg.congestion = seg.currentSpeedKmh >= seg.baseSpeedKmh * 0.65 ? "free" : "moderate";
        seg.lastUpdated = new Date().toISOString();
        trafficEventBus.publish({ event: "segment_updated", data: { ...seg } });
      }
    }
  }

  const actionMap: Record<RecommendationState, AuditLogEntry["action"]> = {
    approved: "approve",
    simulated: "simulate",
    dismissed: "dismiss",
    pending: "simulate",
  };

  store.auditLog.unshift({
    id: `aud-${Date.now().toString(36)}`,
    actor,
    action: actionMap[state],
    targetId: recId,
    summaryAr: `${state === "approved" ? "اعتماد" : state === "simulated" ? "محاكاة" : "تجاهل"} التوصية: ${rec.titleAr}`,
    timestamp: new Date().toISOString(),
  });

  return rec;
}

/**
 * Generates new heuristic AI recommendations for any slow segments (< 15 km/h)
 * that do not yet have an active pending/simulated recommendation.
 */
export function generateDynamicRecommendations(): TrafficRecommendation[] {
  const store = getStore();
  const created: TrafficRecommendation[] = [];

  for (const seg of store.segments) {
    if (seg.currentSpeedKmh >= 15 || seg.isClosed) continue;
    const alreadyCovered = store.recommendations.some(
      (r) =>
        r.state !== "dismissed" &&
        r.affectedSegmentIds.includes(seg.id)
    );
    if (alreadyCovered) continue;

    const mid = seg.coordinates[Math.floor(seg.coordinates.length / 2)];
    const rec: TrafficRecommendation = {
      id: `rec-${Date.now().toString(36)}-${seg.id.slice(-4)}`,
      intersectionNameAr: seg.nameAr,
      location: mid,
      actionType: "temporary_closure",
      titleAr: `إغلاق فتحة الدخول المزدحمة عند ${seg.nameAr} وفتح المسار البديل`,
      closeTargetAr: `إغلاق الفتحة المؤدية إلى ${seg.nameAr} مؤقتاً لتخفيف الاختناق`,
      openTargetAr: `فتح فتحة التحويل الجانبية نحو أقرب محور بديل (الطريق الدائري / الشط)`,
      rationaleAr: `رصد تباطؤ في السرعة إلى ${seg.currentSpeedKmh} كم/س مع معامل ذروة ${Math.round(seg.peakHourFactor * 100)}%.`,
      estimatedDelayReductionPct: 26,
      affectedSegmentIds: [seg.id],
      state: "pending",
      createdAt: new Date().toISOString(),
    };

    store.recommendations.unshift(rec);
    created.push(rec);
    trafficEventBus.publish({ event: "recommendation_updated", data: rec });
  }

  return created;
}
