# مسار طرابلس | Tripoli Smart Traffic MVP

منصة ويب متجاوبة باللغة العربية (RTL) للتوجيه المروري الذكي وتنسيق غرفة عمليات المرور في ليبيا (انطلاقاً من طرابلس).

## التقنيات المستخدمة (Tech Stack)
- **Next.js 15 (App Router) + TypeScript + Tailwind CSS**
- **Decoupled Ingestion & Real-Time Streaming:** فصل طبقة استقبال البيانات (`/api/v1/ingestion/*`) عن الواجهة عبر **Server-Sent Events (SSE)** (`/api/v1/stream`) وناقل أحداث (`event-bus.ts`) قابل للاستبدال بـ Redis/Kafka لاحقاً.
- **Map Abstraction Layer (Provider Pattern):** دعم OpenStreetMap كخيار افتراضي منخفض التكلفة، مع محولات قابلة للتفعيل عبر متغيرات البيئة لـ Mapbox و Google Maps.
- **Offline-first Caching:** تخزين محلي (`localStorage` مع TTL) للمسارات النشطة وآخر حالة للخريطة عند ضعف الاتصال.

## هيكل المجلدات (Folder Structure)
```text
src/
├── types/traffic.ts                  # تعريفات TypeScript الأساسية
├── data/tripoli-seed.ts              # بيانات طرابلس (المعالم، المحاور، البلاغات، التوصيات)
├── components/TripoliMap.tsx         # خريطة طرابلس التفاعلية + طبقة Heatmap
├── lib/
│   ├── map/map-provider.ts           # نمط Provider للخرائط (OSM / Mapbox / Google)
│   ├── ingestion/
│   │   ├── event-bus.ts              # ناقل الأحداث اللحظي
│   │   ├── ingestion-service.ts      # معالجة البلاغات والسرعات المجهولة (<10 كم/س)
│   │   └── use-traffic-stream.ts     # Hook الاتصال بـ SSE مع Fallback محلي
│   ├── ai/routing-engine.ts          # ترتيب المسارات، معامل الذروة، ومحاكاة التحويلات
│   └── cache/offline-cache.ts        # التخزين المحلي للاتصال الضعيف
└── app/
    ├── page.tsx                      # الصفحة الرئيسية
    ├── driver/page.tsx               # شاشة السائق (RTL)
    ├── police/page.tsx               # لوحة تحكم المرور + Heatmap + Audit Log
    └── api/v1/
        ├── ingestion/incidents/route.ts
        ├── ingestion/telemetry/route.ts
        ├── recommendations/route.ts
        └── stream/route.ts           # بث SSE اللحظي
```

## عقود واجهات البرمجة (API Contracts)
- `GET /api/v1/stream` — بث SSE لحظي (`snapshot`, `incident_created`, `incident_updated`, `segment_updated`, `recommendation_updated`).
- `GET /api/v1/ingestion/incidents` — جلب البلاغات النشطة.
- `POST /api/v1/ingestion/incidents` — إرسال بلاغ جديد (`type`, `titleAr`, `location`, `roadNameAr`).
- `PATCH /api/v1/ingestion/incidents` — إغلاق بلاغ (`incidentId`, `actor`).
- `POST /api/v1/ingestion/telemetry` — استقبال سرعة GPS مجهولة الهوية (`segmentId`, `speedKmh`, `location`) دون أي بيانات شخصية (PII).
- `GET /api/v1/recommendations` — جلب التوصيات وسجل التدقيق.
- `POST /api/v1/recommendations` — توليد توصيات ديناميكية للمحاور البطيئة (< 15 كم/س).
- `PATCH /api/v1/recommendations` — محاكاة أو اعتماد أو تجاهل توصية (`recommendationId`, `state`, `actor`).

## التشغيل المحلي (Setup)
```bash
cp .env.example .env.local
npm install
npm run dev
```
ثم افتح المتصفح على `http://localhost:3000`.
