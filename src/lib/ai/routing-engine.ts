import { TRIPOLI_LANDMARKS } from "@/data/tripoli-seed";
import type {
  LatLng,
  RoadSegment,
  RouteOption,
  TrafficIncident,
  TrafficRecommendation,
} from "@/types/traffic";

function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Predictive peak-hour multiplier (0.0 - 1.0) based on Tripoli rush hours (08:00-10:00, 14:00-16:30).
 */
export function getPredictivePeakFactor(date = new Date()): number {
  const hour = date.getHours() + date.getMinutes() / 60;
  if ((hour >= 7.5 && hour <= 10) || (hour >= 13.5 && hour <= 16.5)) {
    return 0.85;
  }
  if (hour >= 17 && hour <= 20.5) {
    return 0.6;
  }
  return 0.25;
}

/**
 * Ranks candidate routes between two Tripoli landmarks, balancing distance,
 * live congestion, and reported road closures.
 */
export function rankRoutes(
  originId: string,
  destinationId: string,
  segments: RoadSegment[],
  incidents: TrafficIncident[]
): RouteOption[] {
  const origin = TRIPOLI_LANDMARKS.find((l) => l.id === originId) ?? TRIPOLI_LANDMARKS[0];
  const dest = TRIPOLI_LANDMARKS.find((l) => l.id === destinationId) ?? TRIPOLI_LANDMARKS[4];

  const directDist = Math.max(1.8, haversineKm(origin.location, dest.location));
  const peakFactor = getPredictivePeakFactor();

  const activeClosures = incidents.filter(
    (i) => i.status !== "resolved" && i.type === "road_closure"
  );

  const isQasrArea = originId.startsWith("qasr-") || destinationId.startsWith("qasr-");

  const qasrMainSegs = segments.filter((s) =>
    ["seg-qasr-airport", "seg-qasr-main"].includes(s.id)
  );
  const qasrSalahBypass = segments.filter((s) =>
    ["seg-qasr-salah", "seg-qasr-wadi-rabie"].includes(s.id)
  );
  const qasrSouthSegs = segments.filter((s) =>
    ["seg-qasr-subaiya", "seg-qasr-main"].includes(s.id)
  );

  // Build 3 realistic candidate corridors (Qasr Bin Ghashir or Central Tripoli)
  const centralSegs = segments.filter((s) =>
    ["seg-omar-mukhtar", "seg-bab-ben-ghashir", "seg-sidi-masri"].includes(s.id)
  );
  const coastalSegs = segments.filter((s) =>
    ["seg-shatt-west", "seg-ring-2", "seg-shatt-east"].includes(s.id)
  );
  const southernSegs = segments.filter((s) =>
    ["seg-bab-ben-ghashir", "seg-airport-north"].includes(s.id)
  );

  const candidates: Array<{ id: string; labelAr: string; segs: RoadSegment[]; distMult: number }> = isQasrArea
    ? [
        { id: "route-qasr-bypass", labelAr: "مسار صلاح الدين - وادي الربيع (بديل سريع)", segs: qasrSalahBypass, distMult: 1.15 },
        { id: "route-qasr-main", labelAr: "طريق المطار - وسط قصر بن غشير", segs: qasrMainSegs, distMult: 1.0 },
        { id: "route-qasr-south", labelAr: "المحور الجنوبي (طريق السبيعة)", segs: qasrSouthSegs, distMult: 1.2 },
      ]
    : [
        { id: "route-coastal", labelAr: "المسار الساحلي / الدائري الثاني (موصى به)", segs: coastalSegs, distMult: 1.18 },
        { id: "route-central", labelAr: "المحور الوسطي (عمر المختار - باب بن غشير)", segs: centralSegs, distMult: 1.0 },
        { id: "route-southern", labelAr: "المحور الجنوبي (طريق المطار)", segs: southernSegs, distMult: 1.12 },
      ];

  const options: RouteOption[] = candidates.map((c) => {
    const distanceKm = Number((directDist * c.distMult).toFixed(1));
    const hasClosure = c.segs.some((s) => s.isClosed);
    const avgSpeed =
      c.segs.length > 0
        ? c.segs.reduce((acc, s) => acc + Math.max(5, s.currentSpeedKmh), 0) / c.segs.length
        : 40;

    const avgPeak =
      c.segs.length > 0
        ? c.segs.reduce((acc, s) => acc + s.peakHourFactor, 0) / c.segs.length
        : 0.5;

    const congestionPenalty = Math.round((1 - Math.min(1, avgSpeed / 65)) * 70 + avgPeak * peakFactor * 30);
    const closurePenalty = hasClosure ? 50 : 0;
    const congestionScore = Math.min(100, congestionPenalty + closurePenalty);

    const estimatedMinutes = Math.max(
      4,
      Math.round((distanceKm / Math.max(8, avgSpeed)) * 60 + (hasClosure ? 15 : 0))
    );

    const warningsAr: string[] = [];
    if (hasClosure) {
      warningsAr.push("يحتوي المسار على إغلاق طريق مبلغ عنه");
    }
    if (avgSpeed < 15) {
      warningsAr.push("تباطؤ شديد (< 15 كم/س) بسبب الازدحام");
    }
    if (activeClosures.length > 0 && c.id === "route-southern") {
      warningsAr.push("إغلاق نشط على طريق المطار - التقاطع الشمالي");
    }

    const geometry: LatLng[] = [
      origin.location,
      ...c.segs.flatMap((s) => s.coordinates),
      dest.location,
    ];

    return {
      id: c.id,
      labelAr: c.labelAr,
      segments: c.segs.map((s) => s.id),
      geometry,
      distanceKm,
      estimatedMinutes,
      congestionScore,
      hasClosure,
      warningsAr,
    };
  });

  return options.sort((a, b) => a.congestionScore - b.congestionScore || a.estimatedMinutes - b.estimatedMinutes);
}

/**
 * Simulates the impact of a traffic-control recommendation on affected segments.
 */
export function simulateRecommendationImpact(
  rec: TrafficRecommendation,
  segments: RoadSegment[]
): {
  beforeAvgSpeedKmh: number;
  afterAvgSpeedKmh: number;
  estimatedDelayReductionPct: number;
  summaryAr: string;
} {
  const affected = segments.filter((s) => rec.affectedSegmentIds.includes(s.id));
  const beforeAvg =
    affected.length > 0
      ? Math.round(affected.reduce((a, s) => a + s.currentSpeedKmh, 0) / affected.length)
      : 10;

  const recoveryRatio = Math.min(0.85, rec.estimatedDelayReductionPct / 100 + 0.35);
  const afterAvg = Math.min(65, Math.round(beforeAvg + (58 - beforeAvg) * recoveryRatio));

  return {
    beforeAvgSpeedKmh: beforeAvg,
    afterAvgSpeedKmh: afterAvg,
    estimatedDelayReductionPct: rec.estimatedDelayReductionPct,
    summaryAr: `محاكاة التأثير عند ${rec.intersectionNameAr}: ارتفاع متوسط السرعة من ${beforeAvg} إلى ${afterAvg} كم/س (تحسن ${rec.estimatedDelayReductionPct}%).`,
  };
}
