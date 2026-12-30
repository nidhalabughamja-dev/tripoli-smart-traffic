import { trafficEventBus } from "@/lib/ingestion/event-bus";
import { getSnapshot } from "@/lib/ingestion/ingestion-service";
import type { StreamEvent } from "@/types/traffic";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      const send = (payload: StreamEvent) => {
        const chunk = `event: ${payload.event}\ndata: ${JSON.stringify(payload.data)}\n\n`;
        controller.enqueue(encoder.encode(chunk));
      };

      // Initial snapshot
      const snapshot = getSnapshot();
      send({
        event: "snapshot",
        data: {
          incidents: snapshot.incidents,
          segments: snapshot.segments,
          recommendations: snapshot.recommendations,
        },
      });

      const unsubscribe = trafficEventBus.subscribe((event) => {
        send(event);
      });

      const heartbeat = setInterval(() => {
        controller.enqueue(encoder.encode(": keepalive\n\n"));
      }, 20_000);

      req.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
