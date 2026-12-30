"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Flame,
  Play,
  Radio,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { TripoliMap } from "@/components/TripoliMap";
import type { MapSimulationState } from "@/components/TripoliLeafletMap";
import { useTrafficStream } from "@/lib/ingestion/use-traffic-stream";
import type {
  AuditLogEntry,
  LatLng,
  RecommendationState,
  TrafficIncident,
  TrafficRecommendation,
} from "@/types/traffic";

interface SimulationOutput {
  beforeAvgSpeedKmh: number;
  afterAvgSpeedKmh: number;
  estimatedDelayReductionPct: number;
  summaryAr: string;
}

export default function PoliceDashboardPage() {
  const { incidents: streamIncidents, segments, recommendations: streamRecs, connected } =
    useTrafficStream();
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [simulateCars, setSimulateCars] = useState(true);
  const [activeSimulation, setActiveSimulation] = useState<MapSimulationState | null>(null);
  const [focusLocation, setFocusLocation] = useState<LatLng | null>(null);
  const [mapStyle, setMapStyle] = useState<"streets" | "satellite">("streets");
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [simResult, setSimResult] = useState<string | null>(null);
  const [simByRecId, setSimByRecId] = useState<Record<string, SimulationOutput>>({});
  const [localRecOverrides, setLocalRecOverrides] = useState<Record<string, TrafficRecommendation>>({});
  const [resolvedIds, setResolvedIds] = useState<Record<string, boolean>>({});
  const [extraRecs, setExtraRecs] = useState<TrafficRecommendation[]>([]);

  const incidents: TrafficIncident[] = streamIncidents.map((i) =>
    resolvedIds[i.id] ? { ...i, status: "resolved" } : i
  );

  const recommendations: TrafficRecommendation[] = [
    ...extraRecs.filter((er) => !streamRecs.some((sr) => sr.id === er.id)),
    ...streamRecs,
  ].map((r) => localRecOverrides[r.id] ?? r);

  useEffect(() => {
    fetch("/api/v1/recommendations")
      .then((r) => r.json())
      .then((data: { auditLog?: AuditLogEntry[] }) => {
        if (data.auditLog) setAuditLog(data.auditLog);
      })
      .catch(() => {});
  }, []);

  async function handleResolveIncident(incidentId: string) {
    setResolvedIds((prev) => ({ ...prev, [incidentId]: true }));
    await fetch("/api/v1/ingestion/incidents", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ incidentId, actor: "غرفة عمليات مرور طرابلس" }),
    });
    const res = await fetch("/api/v1/recommendations");
    if (res.ok) {
      const data = (await res.json()) as { auditLog?: AuditLogEntry[] };
      if (data.auditLog) setAuditLog(data.auditLog);
    }
  }

  async function handleRecommendationAction(
    recommendationId: string,
    state: RecommendationState
  ) {
    const res = await fetch("/api/v1/recommendations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recommendationId,
        state,
        actor: "ضابط المرور المناوب",
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        recommendation?: TrafficRecommendation;
        simulation?: SimulationOutput;
        auditLog?: AuditLogEntry[];
      };
      if (data.recommendation) {
        setLocalRecOverrides((prev) => ({
          ...prev,
          [data.recommendation!.id]: data.recommendation!,
        }));
      }
      if (data.simulation) {
        setSimByRecId((prev) => ({ ...prev, [recommendationId]: data.simulation! }));
        setSimResult(data.simulation.summaryAr);
        const recObj = recommendations.find((r) => r.id === recommendationId);
        if (recObj) {
          setSimulateCars(true);
          setActiveSimulation({
            recId: recObj.id,
            intersectionNameAr: recObj.intersectionNameAr,
            location: recObj.location,
            affectedSegmentIds: recObj.affectedSegmentIds,
            beforeSpeedKmh: data.simulation.beforeAvgSpeedKmh,
            afterSpeedKmh: data.simulation.afterAvgSpeedKmh,
          });
          setFocusLocation({ ...recObj.location });
        }
      }
      if (data.auditLog) {
        setAuditLog(data.auditLog);
      }
    }
  }

  async function handleRunAiAnalysis() {
    const res = await fetch("/api/v1/recommendations", { method: "POST" });
    if (res.ok) {
      const data = (await res.json()) as { created?: TrafficRecommendation[] };
      const created = data.created ?? [];
      if (created.length > 0) {
        setExtraRecs((prev) => [...created, ...prev]);
      }
      setSimResult(
        created.length > 0
          ? `رصد الذكاء الاصطناعي ${created.length} توصية جديدة لفتح/إغلاق الفتحات المرورية.`
          : "تم فحص جميع المحاور؛ التوصيات الحالية تغطي كافة نقاط الازدحام."
      );
    }
  }

  // Queue strictly filtered to traffic jams only (other incident types hidden)
  const activeJamIncidents = incidents.filter(
    (i) => i.status !== "resolved" && i.type === "traffic_jam"
  );
  const slowSegmentsCount = segments.filter((s) => s.currentSpeedKmh < 15).length;

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800"
            aria-label="العودة للرئيسية"
          >
            <ArrowRight className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-lg font-bold text-white">لوحة تحكم مرور طرابلس</h1>
            <p className="text-xs text-slate-400">
              مراقبة لحظية للازدحام، البلاغات، ومحاكاة التحويلات المرورية
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSimulateCars((v) => !v)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              simulateCars
                ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                : "border-slate-700 bg-slate-800 text-slate-300"
            }`}
          >
            {simulateCars ? "محاكاة السيارات مفعّلة" : "تفعيل محاكاة السيارات"}
          </button>

          <button
            type="button"
            onClick={() => setMapStyle((s) => (s === "streets" ? "satellite" : "streets"))}
            className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            {mapStyle === "streets" ? "عرض القمر الصناعي" : "عرض الشوارع"}
          </button>

          <button
            type="button"
            onClick={() => setShowHeatmap((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              showHeatmap
                ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                : "border-slate-700 bg-slate-800 text-slate-300"
            }`}
          >
            <Flame className="h-4 w-4" />
            {showHeatmap ? "الخريطة الحرارية مفعّلة" : "تفعيل الخريطة الحرارية"}
          </button>

          <span
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
              connected
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-slate-700 bg-slate-800 text-slate-400"
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {connected ? "بث SSE نشط" : "غير متصل"}
          </span>
        </div>
      </header>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5">
          <div className="text-xs text-slate-400">بلاغات الازدحام النشطة</div>
          <div className="mt-1 text-2xl font-bold text-white">{activeJamIncidents.length}</div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5">
          <div className="text-xs text-slate-400">محاور بطيئة (&lt;15 كم/س)</div>
          <div className="mt-1 text-2xl font-bold text-red-400">{slowSegmentsCount}</div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5">
          <div className="text-xs text-slate-400">توصيات قيد المراجعة</div>
          <div className="mt-1 text-2xl font-bold text-amber-300">
            {recommendations.filter((r) => r.state === "pending" || r.state === "simulated").length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5">
          <div className="text-xs text-slate-400">سجل الإجراءات</div>
          <div className="mt-1 text-2xl font-bold text-sky-300">{auditLog.length}</div>
        </div>
      </div>

      {simResult && (
        <div className="flex items-center gap-2 rounded-xl border border-purple-500/40 bg-purple-950/50 px-4 py-2.5 text-sm text-purple-100">
          <Activity className="h-4 w-4 text-purple-300" />
          <span>{simResult}</span>
        </div>
      )}

      {/* Map + Incidents Queue */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <TripoliMap
            segments={segments}
            incidents={incidents}
            recommendations={recommendations}
            showHeatmap={showHeatmap}
            simulateCars={simulateCars}
            activeSimulation={activeSimulation}
            focusLocation={focusLocation}
            mapStyle={mapStyle}
            heightClass="h-[380px] rounded-2xl border border-slate-800"
          />
        </div>

        {/* Active Traffic Jam Queue (Traffic Jams Only) */}
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 lg:col-span-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <ShieldAlert className="h-4 w-4 text-red-400" />
            طابور بلاغات الازدحام الحية ({activeJamIncidents.length})
          </h2>
          <div className="max-h-[340px] space-y-2.5 overflow-y-auto pl-1">
            {activeJamIncidents.length === 0 && (
              <p className="text-xs text-slate-400">لا توجد بلاغات ازدحام نشطة حالياً.</p>
            )}
            {activeJamIncidents.map((inc) => (
              <div
                key={inc.id}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-white">{inc.titleAr}</div>
                    <div className="text-xs text-slate-400">{inc.roadNameAr}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResolveIncident(inc.id)}
                    className="shrink-0 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                  >
                    إغلاق البلاغ
                  </button>
                </div>
                {inc.descriptionAr && (
                  <p className="mt-1.5 text-xs text-slate-300">{inc.descriptionAr}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* AI Recommendations + Audit Log */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white">
              توصيات الذكاء الاصطناعي (إغلاق / فتح الفتحات المرورية)
            </h2>
            <button
              type="button"
              onClick={handleRunAiAnalysis}
              className="rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1 text-xs font-semibold text-purple-200 hover:bg-purple-500/25"
            >
              تشغيل تحليل الذكاء الاصطناعي
            </button>
          </div>
          <div className="space-y-3">
            {recommendations.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-white">{rec.titleAr}</div>
                    <div className="text-xs text-slate-400">
                      {rec.intersectionNameAr} • خفض التأخير المتوقع: {rec.estimatedDelayReductionPct}%
                    </div>
                  </div>
                  <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-sky-300">
                    {rec.state === "pending"
                      ? "بانتظار القرار"
                      : rec.state === "simulated"
                      ? "تمت المحاكاة"
                      : rec.state === "approved"
                      ? "معتمد ومنفذ"
                      : "متجاهل"}
                  </span>
                </div>

                {(rec.closeTargetAr || rec.openTargetAr) && (
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {rec.closeTargetAr && (
                      <div className="rounded-lg border border-red-500/30 bg-red-950/40 px-2.5 py-2 text-xs text-red-200">
                        <span className="font-bold text-red-300">إغلاق فتحة: </span>
                        {rec.closeTargetAr}
                      </div>
                    )}
                    {rec.openTargetAr && (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-2 text-xs text-emerald-200">
                        <span className="font-bold text-emerald-300">فتح فتحة: </span>
                        {rec.openTargetAr}
                      </div>
                    )}
                  </div>
                )}

                <p className="mt-2 text-xs text-slate-300">{rec.rationaleAr}</p>

                {simByRecId[rec.id] && (
                  <div className="mt-2.5 rounded-lg border border-purple-500/40 bg-purple-950/40 p-2.5 text-xs text-purple-100">
                    <div className="font-bold text-purple-300">نتيجة المحاكاة المباشرة:</div>
                    <div className="mt-1 flex flex-wrap items-center gap-3">
                      <span>السرعة قبل: <strong className="text-red-300">{simByRecId[rec.id].beforeAvgSpeedKmh} كم/س</strong></span>
                      <span>➔</span>
                      <span>السرعة بعد: <strong className="text-emerald-300">{simByRecId[rec.id].afterAvgSpeedKmh} كم/س</strong></span>
                      <span className="rounded bg-purple-500/20 px-2 py-0.5 text-purple-200">
                        تحسن {simByRecId[rec.id].estimatedDelayReductionPct}%
                      </span>
                    </div>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleRecommendationAction(rec.id, "simulated")}
                    className="flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/10 px-3 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/20"
                  >
                    <Play className="h-3.5 w-3.5" /> محاكاة التأثير
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRecommendationAction(rec.id, "approved")}
                    className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> اعتماد وتنفيذ
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRecommendationAction(rec.id, "dismissed")}
                    className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                  >
                    <XCircle className="h-3.5 w-3.5" /> تجاهل
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Audit Log */}
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 lg:col-span-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <ClipboardList className="h-4 w-4 text-amber-400" />
            سجل التدقيق (Audit Log)
          </h2>
          <div className="max-h-[280px] space-y-2 overflow-y-auto pl-1">
            {auditLog.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 text-xs"
              >
                <div className="font-semibold text-slate-200">{entry.summaryAr}</div>
                <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                  <span>{entry.actor}</span>
                  <span>{new Date(entry.timestamp).toLocaleTimeString("ar-LY")}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
