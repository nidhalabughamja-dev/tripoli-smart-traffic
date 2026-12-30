import Link from "next/link";
import { Car, ShieldCheck, Radio, Layers } from "lucide-react";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-12">
      <div className="mb-10 space-y-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
          <Radio className="h-3.5 w-3.5" />
          بث لحظي مفصول عبر SSE + تخزين محلي للاتصال الضعيف
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          منصة مسار طرابلس الذكية للمرور
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
          نموذج أولي (MVP) باللغة العربية للتوجيه المروري الذكي، الإبلاغ المجتمعي عن الحوادث
          والإغلاقات، وتنسيق غرفة عمليات المرور في طرابلس.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Link
          href="/driver"
          className="group rounded-2xl border border-slate-800 bg-slate-900/80 p-6 transition hover:border-sky-500/50 hover:bg-slate-900"
        >
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
            <Car className="h-6 w-6" />
          </div>
          <h2 className="mb-2 text-xl font-bold text-white group-hover:text-sky-300">
            تطبيق السائق (Driver App)
          </h2>
          <p className="text-sm text-slate-400">
            خريطة حية، اختيار المسار والبدائل، تنبيهات صوتية وشريطية للإغلاقات، وبلاغ بلمسة واحدة
            مع عداد نقاط الثقة.
          </p>
        </Link>

        <Link
          href="/police"
          className="group rounded-2xl border border-slate-800 bg-slate-900/80 p-6 transition hover:border-amber-500/50 hover:bg-slate-900"
        >
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h2 className="mb-2 text-xl font-bold text-white group-hover:text-amber-300">
            لوحة تحكم المرور (Traffic Police)
          </h2>
          <p className="text-sm text-slate-400">
            خريطة حرارية للازدحام، طابور البلاغات الحية، توصيات الذكاء الاصطناعي للتحويلات،
            وسجل التدقيق.
          </p>
        </Link>
      </div>

      <div className="mt-8 flex items-center gap-2 text-xs text-slate-500">
        <Layers className="h-4 w-4" />
        <span>
          مزود الخرائط الافتراضي: OpenStreetMap (قابل للتبديل إلى Mapbox أو Google Maps عبر
          متغيرات البيئة)
        </span>
      </div>
    </main>
  );
}
