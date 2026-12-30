"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Award,
  Clock,
  CornerUpLeft,
  LocateFixed,
  MapPin,
  Navigation,
  Plus,
  Radio,
  Search,
  Send,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from "lucide-react";
import { GOOGLE_KEY_STORAGE, TripoliMap } from "@/components/TripoliMap";
import { TRIPOLI_LANDMARKS } from "@/data/tripoli-seed";
import { rankRoutes } from "@/lib/ai/routing-engine";
import { loadOfflineCache, saveOfflineCache } from "@/lib/cache/offline-cache";
import { useTrafficStream } from "@/lib/ingestion/use-traffic-stream";
import type { IncidentType, LatLng, RouteOption } from "@/types/traffic";

const QUICK_REPORTS: Array<{ type: IncidentType; labelAr: string; defaultTitle: string }> = [
  { type: "traffic_jam", labelAr: "ازدحام", defaultTitle: "ازدحام مروري مفاجئ" },
  { type: "road_closure", labelAr: "إغلاق طريق", defaultTitle: "إغلاق طريق أمام الحركة" },
  { type: "checkpoint", labelAr: "نقطة تفتيش", defaultTitle: "نقطة تفتيش مرورية" },
  { type: "pothole", labelAr: "حفرة", defaultTitle: "حفرة خطرة في المسار" },
  { type: "accident", labelAr: "حادث", defaultTitle: "حادث مروري يعيق السير" },
];

const FILTER_CHIPS: Array<{ id: IncidentType | "all"; labelAr: string }> = [
  { id: "all", labelAr: "الكل" },
  { id: "traffic_jam", labelAr: "ازدحام" },
  { id: "road_closure", labelAr: "إغلاقات" },
  { id: "checkpoint", labelAr: "تفتيش" },
];

export default function DriverAppPage() {
  const { incidents, segments, connected, offlineFallback } = useTrafficStream();

  // Google Maps-style search & directions state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [directionsOpen, setDirectionsOpen] = useState(false);
  const [originId, setOriginId] = useState("qasr-airport-junction");
  const [destId, setDestId] = useState("qasr-center");
  const [selectedRouteId, setSelectedRouteId] = useState<string>("route-qasr-bypass");
  const [focusLocation, setFocusLocation] = useState<LatLng | null>(null);
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [activeFilter, setActiveFilter] = useState<IncidentType | "all">("all");

  // Controls & reporting state
  const [showTraffic, setShowTraffic] = useState(true);
  const [mapStyle, setMapStyle] = useState<"streets" | "satellite">("streets");
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [trustPoints, setTrustPoints] = useState(120);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [pickLocationMode, setPickLocationMode] = useState(false);
  const [googleKeyModalOpen, setGoogleKeyModalOpen] = useState(false);
  const [googleKeyInput, setGoogleKeyInput] = useState("");

  useEffect(() => {
    const saved = loadOfflineCache<number>("driver_trust_points");
    if (typeof saved === "number") setTrustPoints(saved);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 4500);
    return () => clearTimeout(t);
  }, [toastMsg]);

  function locateUser(centerMap = true) {
    if (typeof window === "undefined") return;
    if (!("geolocation" in navigator)) {
      setPickLocationMode(true);
      setToastMsg("المتصفح لا يدعم GPS — انقر على موقعك في الخريطة لتحديده.");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const accuracy = pos.coords.accuracy ?? 9999;
        setLocating(false);

        if (accuracy > 300) {
          setPickLocationMode(true);
          if (centerMap) {
            setToastMsg(
              `موقع الجهاز تقريبي فقط (±${Math.round(accuracy)}م) — انقر على مكانك الصحيح في الخريطة لتثبيته.`
            );
          }
          return;
        }

        setUserLocation(loc);
        setPickLocationMode(false);
        if (centerMap) setFocusLocation({ ...loc });
        setToastMsg("تم تحديد موقعك عبر GPS بدقة.");
      },
      (err) => {
        setLocating(false);
        if (centerMap) {
          setPickLocationMode(true);
          setToastMsg(
            err.code === err.PERMISSION_DENIED
              ? "صلاحية الموقع مرفوضة في المتصفح — انقر على الخريطة لتحديد موقعك يدوياً."
              : "تعذر التقاط إشارة GPS دقيقة على هذا الجهاز — انقر على الخريطة لتحديد موقعك يدوياً."
          );
        }
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
    );
  }

  useEffect(() => {
    locateUser(false);
  }, []);

  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return TRIPOLI_LANDMARKS.slice(0, 6);
    return TRIPOLI_LANDMARKS.filter((lm) => lm.nameAr.includes(q));
  }, [searchQuery]);

  const filteredIncidents = useMemo(() => {
    if (activeFilter === "all") return incidents;
    return incidents.filter((i) => i.type === activeFilter);
  }, [incidents, activeFilter]);

  const routes: RouteOption[] = useMemo(() => {
    if (!directionsOpen) return [];
    const ranked = rankRoutes(originId, destId, segments, incidents);
    saveOfflineCache("active_routes", ranked);
    return ranked;
  }, [directionsOpen, originId, destId, segments, incidents]);

  const activeRoute = routes.find((r) => r.id === selectedRouteId) ?? routes[0];
  const criticalAlerts = incidents.filter(
    (i) => i.status !== "resolved" && (i.type === "road_closure" || i.severity === "critical")
  );

  // Voice alert for critical closures
  useEffect(() => {
    if (!voiceEnabled || criticalAlerts.length === 0 || typeof window === "undefined") return;
    if (!("speechSynthesis" in window)) return;
    const latest = criticalAlerts[0];
    const utterance = new SpeechSynthesisUtterance(
      `تنبيه مروري: ${latest.titleAr} في ${latest.roadNameAr}`
    );
    utterance.lang = "ar";
    utterance.rate = 1.05;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }, [criticalAlerts.length, voiceEnabled]);

  function handleSelectPlace(landmarkId: string) {
    const lm = TRIPOLI_LANDMARKS.find((l) => l.id === landmarkId);
    if (!lm) return;
    setSearchQuery(lm.nameAr);
    setDestId(lm.id);
    setFocusLocation({ ...lm.location });
    setSearchFocused(false);
    setDirectionsOpen(true);
  }

  function handleSwapPoints() {
    setOriginId(destId);
    setDestId(originId);
  }

  async function handleQuickReport(item: (typeof QUICK_REPORTS)[number]) {
    setSubmitting(true);
    try {
      const origin = TRIPOLI_LANDMARKS.find((l) => l.id === originId) ?? TRIPOLI_LANDMARKS[0];
      const res = await fetch("/api/v1/ingestion/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: item.type,
          titleAr: item.defaultTitle,
          location: {
            lat: origin.location.lat + (Math.random() - 0.5) * 0.01,
            lng: origin.location.lng + (Math.random() - 0.5) * 0.01,
          },
          roadNameAr: origin.nameAr,
        }),
      });
      if (res.ok) {
        const nextPoints = trustPoints + 15;
        setTrustPoints(nextPoints);
        saveOfflineCache("driver_trust_points", nextPoints);
        setToastMsg(`تم إرسال بلاغ (${item.labelAr})! +15 نقطة ثقة`);
        setReportSheetOpen(false);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendSlowTelemetry() {
    await fetch("/api/v1/ingestion/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        segmentId: "seg-qasr-airport",
        speedKmh: 7,
        location: { lat: 32.7479, lng: 13.1435 },
      }),
    });
    setToastMsg("تم إرسال قياس سرعة مجهول الهوية (< 10 كم/س) لتحديث الخريطة لحظياً.");
    setReportSheetOpen(false);
  }

  return (
    <div className="relative h-screen w-full overflow-hidden bg-slate-950">
      {/* Full-Screen Interactive Map */}
      <TripoliMap
        segments={segments}
        incidents={filteredIncidents}
        routes={routes}
        selectedRouteId={activeRoute?.id}
        showTraffic={showTraffic}
        mapStyle={mapStyle}
        focusLocation={focusLocation}
        userLocation={userLocation}
        heightClass="h-screen w-full"
        onSelectRoute={(id) => setSelectedRouteId(id)}
        onMapClick={
          pickLocationMode
            ? (loc) => {
                setUserLocation(loc);
                setPickLocationMode(false);
                setToastMsg("تم تثبيت موقعك على الخريطة بنجاح.");
              }
            : undefined
        }
      />

      {/* Top-Right Floating Google Maps Search & Directions Card */}
      <div className="pointer-events-none absolute right-3 top-3 z-[1000] flex w-[calc(100%-1.5rem)] max-w-md flex-col gap-2 sm:right-4 sm:top-4">
        <div className="pointer-events-auto rounded-2xl bg-white text-slate-900 shadow-2xl ring-1 ring-black/10">
          {/* Search Bar */}
          <div className="flex items-center gap-2 px-3 py-2.5">
            <Link
              href="/"
              className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100"
              title="الرئيسية"
            >
              <ArrowRight className="h-5 w-5" />
            </Link>

            <div className="relative flex-1">
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="ابحث في خريطة قصر بن غشير وطرابلس..."
                className="w-full bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchFocused(false);
                }}
                className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="مسح البحث"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <Search className="h-4 w-4 text-slate-400" />
            )}

            <div className="h-6 w-px bg-slate-200" />

            <button
              type="button"
              onClick={() => setDirectionsOpen((v) => !v)}
              className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                directionsOpen
                  ? "bg-blue-600 text-white"
                  : "bg-blue-50 text-blue-600 hover:bg-blue-100"
              }`}
              title="الاتجاهات"
            >
              <CornerUpLeft className="h-4 w-4" />
              <span>الاتجاهات</span>
            </button>
          </div>

          {/* Search Autocomplete Dropdown */}
          {searchFocused && (
            <div className="max-h-60 overflow-y-auto border-t border-slate-100 py-1">
              {searchSuggestions.length === 0 ? (
                <div className="px-4 py-3 text-xs text-slate-500">لا توجد نتائج مطابقة في طرابلس</div>
              ) : (
                searchSuggestions.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => handleSelectPlace(lm.id)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-right text-sm text-slate-800 hover:bg-slate-50"
                  >
                    <MapPin className="h-4 w-4 shrink-0 text-blue-600" />
                    <span className="font-medium">{lm.nameAr}</span>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Google Maps Directions Panel */}
          {directionsOpen && (
            <div className="border-t border-slate-200 p-3 space-y-3">
              <div className="flex items-center gap-2">
                <div className="flex-1 space-y-2">
                  <select
                    value={originId}
                    onChange={(e) => setOriginId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
                  >
                    {TRIPOLI_LANDMARKS.map((lm) => (
                      <option key={lm.id} value={lm.id}>
                        من: {lm.nameAr}
                      </option>
                    ))}
                  </select>
                  <select
                    value={destId}
                    onChange={(e) => setDestId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
                  >
                    {TRIPOLI_LANDMARKS.map((lm) => (
                      <option key={lm.id} value={lm.id}>
                        إلى: {lm.nameAr}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleSwapPoints}
                  className="rounded-full border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
                  title="تبديل"
                >
                  <ArrowUpDown className="h-4 w-4" />
                </button>
              </div>

              {/* Route Cards */}
              <div className="max-h-56 space-y-2 overflow-y-auto">
                {routes.map((route) => {
                  const isSelected = route.id === activeRoute?.id;
                  return (
                    <button
                      key={route.id}
                      type="button"
                      onClick={() => setSelectedRouteId(route.id)}
                      className={`w-full rounded-xl border p-2.5 text-right transition ${
                        isSelected
                          ? "border-blue-600 bg-blue-50/70"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">{route.labelAr}</span>
                        <span className="flex items-center gap-1 rounded-lg bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">
                          <Clock className="h-3 w-3" /> {route.estimatedMinutes} د
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-600">
                        <span>{route.distanceKm} كم</span>
                        <span>•</span>
                        <span>الازدحام: {route.congestionScore}%</span>
                      </div>
                      {route.warningsAr.length > 0 && (
                        <div className="mt-1 text-[11px] font-semibold text-amber-700">
                          {route.warningsAr.join(" • ")}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Google Maps Filter Chips */}
        <div className="pointer-events-auto flex flex-wrap gap-1.5">
          {FILTER_CHIPS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setActiveFilter(chip.id)}
              className={`rounded-full px-3 py-1 text-xs font-semibold shadow-md transition ${
                activeFilter === chip.id
                  ? "bg-blue-600 text-white"
                  : "bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {chip.labelAr}
            </button>
          ))}
        </div>
      </div>

      {/* Top-Left Floating Status Pills */}
      <div className="pointer-events-none absolute left-3 top-3 z-[1000] hidden flex-wrap items-center gap-2 sm:left-4 sm:top-4 md:flex">
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-lg">
          {connected ? (
            <>
              <Radio className="h-3.5 w-3.5 text-emerald-600" />
              <span>مباشر (SSE)</span>
            </>
          ) : (
            <>
              <WifiOff className="h-3.5 w-3.5 text-amber-600" />
              <span>{offlineFallback ? "وضع عدم الاتصال" : "جاري الاتصال"}</span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setVoiceEnabled((v) => !v)}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-lg hover:bg-white"
        >
          {voiceEnabled ? <Volume2 className="h-4 w-4 text-blue-600" /> : <VolumeX className="h-4 w-4" />}
          <span>{voiceEnabled ? "صوت مفعّل" : "مكتوم"}</span>
        </button>

        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-amber-500 px-3 py-1.5 text-xs font-bold text-white shadow-lg">
          <Award className="h-4 w-4" />
          <span>{trustPoints} نقطة</span>
        </div>

        <button
          type="button"
          onClick={() => setGoogleKeyModalOpen(true)}
          className="pointer-events-auto rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-blue-700 shadow-lg hover:bg-white"
        >
          مفتاح Google Maps
        </button>
      </div>

      {/* Google Maps API Key Modal */}
      {googleKeyModalOpen && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 text-slate-900 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-bold">ربط خرائط Google Maps الرسمية</h3>
              <button
                type="button"
                onClick={() => setGoogleKeyModalOpen(false)}
                className="rounded-full p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-slate-600">
              لعرض خرائط Google Maps الرسمية وطبقة الازدحام الحية من Google مباشرة (خطوط خضراء
              وصفراء وحمراء)، الصق مفتاح <strong>Google Maps JavaScript API</strong> هنا:
            </p>
            <input
              type="text"
              value={googleKeyInput}
              onChange={(e) => setGoogleKeyInput(e.target.value)}
              placeholder="AIzaSy..."
              dir="ltr"
              className="mb-3 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  window.localStorage.removeItem(GOOGLE_KEY_STORAGE);
                  window.location.reload();
                }}
                className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                العودة إلى OSM
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!googleKeyInput.trim()) return;
                  window.localStorage.setItem(GOOGLE_KEY_STORAGE, googleKeyInput.trim());
                  window.location.reload();
                }}
                className="rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
              >
                حفظ وتفعيل Google Maps
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Critical Closure Alert Floating Pill */}
      {criticalAlerts.length > 0 && (
        <div className="pointer-events-none absolute bottom-20 left-1/2 z-[1000] w-[92%] max-w-lg -translate-x-1/2 sm:bottom-6">
          <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl bg-red-600 px-4 py-2.5 text-xs font-semibold text-white shadow-2xl">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span className="truncate">
              تنبيه إغلاق: {criticalAlerts[0].titleAr} ({criticalAlerts[0].roadNameAr})
            </span>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div className="absolute bottom-32 left-1/2 z-[1001] -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-emerald-300 shadow-2xl">
          {toastMsg}
        </div>
      )}

      {/* Bottom-Left Google Maps Traffic Legend & Layer Toggle */}
      <div className="pointer-events-auto absolute bottom-5 left-14 z-[1000] flex items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-slate-800 shadow-xl ring-1 ring-black/10">
        <button
          type="button"
          onClick={() => setMapStyle((s) => (s === "streets" ? "satellite" : "streets"))}
          className="rounded-full bg-slate-800 px-2.5 py-0.5 text-white transition hover:bg-slate-700"
        >
          {mapStyle === "streets" ? "قمر صناعي" : "شوارع"}
        </button>
        <button
          type="button"
          onClick={() => setShowTraffic((v) => !v)}
          className={`rounded-full px-2.5 py-0.5 transition ${
            showTraffic ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-700"
          }`}
        >
          طبقة المرور
        </button>
        {showTraffic && (
          <div className="flex items-center gap-2.5">
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> سريع
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> بطيء
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> مزدحم
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-red-950" /> مغلق
            </span>
          </div>
        )}
      </div>

      {/* Bottom-Right Google Maps / Waze Style Report FAB */}
      <div className="absolute bottom-5 right-4 z-[1000] flex flex-col items-end gap-2">
        {reportSheetOpen && (
          <div className="w-72 rounded-2xl bg-white p-3.5 text-slate-900 shadow-2xl ring-1 ring-black/10">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">إبلاغ سريع (بدون بيانات شخصية)</span>
              <button
                type="button"
                onClick={() => setReportSheetOpen(false)}
                className="rounded-full p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_REPORTS.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleQuickReport(item)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-800 hover:border-blue-500 hover:bg-blue-50"
                >
                  {item.labelAr}
                </button>
              ))}
              <button
                type="button"
                onClick={handleSendSlowTelemetry}
                className="flex items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2 py-2 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
              >
                <Send className="h-3 w-3" /> بطء GPS
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPickLocationMode((v) => !v);
              setToastMsg("انقر الآن على مكانك الصحيح فوق الخريطة لتثبيت النقطة الزرقاء.");
            }}
            className={`rounded-full px-3 py-2 text-xs font-bold shadow-2xl ring-1 ring-black/10 transition ${
              pickLocationMode
                ? "bg-emerald-600 text-white"
                : "bg-white text-slate-700 hover:bg-slate-50"
            }`}
            title="تحديد موقعك يدوياً بالنقر على الخريطة"
          >
            {pickLocationMode ? "انقر على الخريطة الآن..." : "تحديد على الخريطة"}
          </button>

          <button
            type="button"
            disabled={locating}
            onClick={() => locateUser(true)}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-slate-700 shadow-2xl ring-1 ring-black/10 transition hover:bg-slate-50 hover:text-blue-600 disabled:opacity-60"
            title="تحديد موقعي الحالي (GPS)"
            aria-label="تحديد موقعي الحالي"
          >
            <LocateFixed className={`h-5 w-5 ${locating ? "animate-spin text-blue-600" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => setReportSheetOpen((v) => !v)}
            className="flex items-center gap-2 rounded-full bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-2xl transition hover:bg-blue-700"
          >
            {reportSheetOpen ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
            <span>إبلاغ</span>
          </button>
        </div>
      </div>
    </div>
  );
}
