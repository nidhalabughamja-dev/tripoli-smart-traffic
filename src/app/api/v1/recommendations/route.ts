import { NextResponse } from "next/server";
import { simulateRecommendationImpact } from "@/lib/ai/routing-engine";
import {
  generateDynamicRecommendations,
  getSnapshot,
  updateRecommendationState,
} from "@/lib/ingestion/ingestion-service";
import type { RecommendationState } from "@/types/traffic";

export async function GET() {
  const { recommendations, auditLog } = getSnapshot();
  return NextResponse.json({ recommendations, auditLog });
}

export async function POST() {
  const created = generateDynamicRecommendations();
  const { recommendations } = getSnapshot();
  return NextResponse.json({ created, recommendations }, { status: 201 });
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      recommendationId?: string;
      state?: RecommendationState;
      actor?: string;
    };

    if (!body.recommendationId || !body.state) {
      return NextResponse.json(
        { error: "Missing recommendationId or state" },
        { status: 400 }
      );
    }

    const updated = updateRecommendationState(
      body.recommendationId,
      body.state,
      body.actor
    );

    if (!updated) {
      return NextResponse.json({ error: "Recommendation not found" }, { status: 404 });
    }

    const { segments, auditLog } = getSnapshot();
    const simulation =
      body.state === "simulated"
        ? simulateRecommendationImpact(updated, segments)
        : undefined;

    return NextResponse.json({
      recommendation: updated,
      simulation,
      auditLog,
    });
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }
}
