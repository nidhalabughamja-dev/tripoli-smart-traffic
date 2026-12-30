import { NextResponse } from "next/server";
import { ingestTelemetry } from "@/lib/ingestion/ingestion-service";
import type { TelemetryPing } from "@/types/traffic";

/**
 * Anonymized GPS speed telemetry endpoint.
 * Strictly no PII (userId, deviceId, plate, IP) is stored or forwarded.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<TelemetryPing>;
    if (!body.segmentId || typeof body.speedKmh !== "number" || !body.location) {
      return NextResponse.json(
        { error: "Missing required fields: segmentId, speedKmh, location" },
        { status: 400 }
      );
    }

    const segment = ingestTelemetry({
      segmentId: body.segmentId,
      location: body.location,
      speedKmh: body.speedKmh,
      timestamp: body.timestamp ?? new Date().toISOString(),
    });

    if (!segment) {
      return NextResponse.json({ error: "Unknown road segment" }, { status: 404 });
    }

    return NextResponse.json({
      segmentId: segment.id,
      congestion: segment.congestion,
      currentSpeedKmh: segment.currentSpeedKmh,
      flaggedSlow: segment.currentSpeedKmh < 10,
    });
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
}
