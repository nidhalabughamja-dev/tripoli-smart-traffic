import { loadOfflineCache, saveOfflineCache } from "@/lib/cache/offline-cache";
import type { LatLng } from "@/types/traffic";

const OSRM_BASE = "https://router.project-osrm.org/route/v1/driving";

/**
 * Snaps a list of waypoints to real OpenStreetMap street geometry via OSRM,
 * caching the result locally for offline-first reuse.
 */
export async function snapWaypointsToRoads(
  cacheKey: string,
  waypoints: LatLng[]
): Promise<LatLng[]> {
  if (waypoints.length < 2) return waypoints;

  const cached = loadOfflineCache<LatLng[]>(`osrm:${cacheKey}`);
  if (cached && cached.length > 2) return cached;

  try {
    const coordsStr = waypoints.map((p) => `${p.lng},${p.lat}`).join(";");
    const res = await fetch(`${OSRM_BASE}/${coordsStr}?overview=full&geometries=geojson`);
    if (!res.ok) return waypoints;

    const data = (await res.json()) as {
      routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>;
    };

    const raw = data.routes?.[0]?.geometry?.coordinates;
    if (!raw || raw.length < 2) return waypoints;

    const snapped: LatLng[] = raw.map(([lng, lat]) => ({ lat, lng }));
    saveOfflineCache(`osrm:${cacheKey}`, snapped, 24 * 60 * 60_000);
    return snapped;
  } catch {
    return waypoints;
  }
}
