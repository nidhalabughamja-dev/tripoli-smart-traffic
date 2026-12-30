"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { TripoliMapProps } from "./TripoliLeafletMap";

const TripoliLeafletMap = dynamic(() => import("./TripoliLeafletMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[380px] w-full items-center justify-center bg-slate-900 text-sm text-slate-400">
      جاري تحميل خريطة طرابلس التفاعلية...
    </div>
  ),
});

const GoogleMapsView = dynamic(() => import("./GoogleMapsView"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[380px] w-full items-center justify-center bg-slate-900 text-sm text-slate-400">
      جاري تحميل خرائط Google Maps...
    </div>
  ),
});

export const GOOGLE_KEY_STORAGE = "tripoli_google_maps_api_key";

export function TripoliMap(props: TripoliMapProps) {
  const [googleKey, setGoogleKey] = useState<string>(
    () => process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? ""
  );

  useEffect(() => {
    if (googleKey) return;
    try {
      const saved = window.localStorage.getItem(GOOGLE_KEY_STORAGE);
      if (saved) setGoogleKey(saved.trim());
    } catch {
      // ignore
    }
  }, [googleKey]);

  if (googleKey) {
    return <GoogleMapsView {...props} apiKey={googleKey} />;
  }

  return <TripoliLeafletMap {...props} />;
}
