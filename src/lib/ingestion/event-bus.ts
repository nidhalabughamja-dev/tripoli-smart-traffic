import type { StreamEvent } from "@/types/traffic";

type Listener = (event: StreamEvent) => void;

class TrafficEventBus {
  private listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  publish(event: StreamEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore broken subscriber streams; cleanup occurs on close
      }
    }
  }

  subscriberCount(): number {
    return this.listeners.size;
  }
}

const globalForBus = globalThis as unknown as { __tripoliEventBus?: TrafficEventBus };

export const trafficEventBus =
  globalForBus.__tripoliEventBus ?? (globalForBus.__tripoliEventBus = new TrafficEventBus());
