import type { LatLng, MapProviderType } from "@/types/traffic";

export interface MapProviderConfig {
  provider: MapProviderType;
  tileUrl: string;
  attribution: string;
  apiKey?: string;
}

export interface MapDirectionsResult {
  provider: MapProviderType;
  distanceKm: number;
  durationMinutes: number;
  polyline: LatLng[];
}

export interface IMapProvider {
  readonly type: MapProviderType;
  getConfig(): MapProviderConfig;
  fetchDirections?(origin: LatLng, destination: LatLng): Promise<MapDirectionsResult>;
}

class OpenStreetMapProvider implements IMapProvider {
  readonly type: MapProviderType = "osm";

  getConfig(): MapProviderConfig {
    return {
      provider: "osm",
      tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OpenStreetMap contributors",
    };
  }
}

class MapboxProvider implements IMapProvider {
  readonly type: MapProviderType = "mapbox";
  private readonly token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

  getConfig(): MapProviderConfig {
    return {
      provider: "mapbox",
      tileUrl: this.token
        ? `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/{z}/{x}/{y}?access_token=${this.token}`
        : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "&copy; Mapbox &copy; OpenStreetMap",
      apiKey: this.token,
    };
  }
}

class GoogleMapsAdapter implements IMapProvider {
  readonly type: MapProviderType = "google";
  private readonly apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

  getConfig(): MapProviderConfig {
    return {
      provider: "google",
      // Fallback to OSM raster tiles unless Google Maps JS SDK is explicitly enabled
      tileUrl: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "Google Maps Adapter (Feature-Flagged)",
      apiKey: this.apiKey,
    };
  }
}

export function getActiveMapProvider(): IMapProvider {
  const flag = (process.env.NEXT_PUBLIC_MAP_PROVIDER ?? "osm").toLowerCase();
  const googleEnabled = process.env.NEXT_PUBLIC_ENABLE_GOOGLE_TRAFFIC_ADAPTER === "true";

  if (flag === "google" && googleEnabled) {
    return new GoogleMapsAdapter();
  }
  if (flag === "mapbox") {
    return new MapboxProvider();
  }
  return new OpenStreetMapProvider();
}
