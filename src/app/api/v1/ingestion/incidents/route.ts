import { NextResponse } from "next/server";
import { getSnapshot, ingestIncident, resolveIncident } from "@/lib/ingestion/ingestion-service";
import type { IncidentType, LatLng } from "@/types/traffic";

export async function GET() {
  const { incidents } = getSnapshot();
  return NextResponse.json({ incidents });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      type?: IncidentType;
      titleAr?: string;
      descriptionAr?: string;
      location?: LatLng;
      roadNameAr?: string;
    };

    if (!body.type || !body.titleAr || !body.location) {
      return NextResponse.json(
        { error: "Missing required fields: type, titleAr, location" },
        { status: 400 }
      );
    }

    const incident = ingestIncident({
      type: body.type,
      titleAr: body.titleAr,
      descriptionAr: body.descriptionAr,
      location: body.location,
      roadNameAr: body.roadNameAr ?? "طرابلس - طريق رئيسي",
    });

    return NextResponse.json({ incident }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as { incidentId?: string; actor?: string };
    if (!body.incidentId) {
      return NextResponse.json({ error: "Missing incidentId" }, { status: 400 });
    }
    const updated = resolveIncident(body.incidentId, body.actor);
    if (!updated) {
      return NextResponse.json({ error: "Incident not found" }, { status: 404 });
    }
    return NextResponse.json({ incident: updated });
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
}
