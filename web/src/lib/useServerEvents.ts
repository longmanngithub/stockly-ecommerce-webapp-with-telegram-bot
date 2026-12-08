"use client";

import { useEffect, useRef } from "react";

export interface StocklyServerEvent {
  type: string;
  provider?: string;
  order_name?: string;
  partner_id?: number | null;
  status?: string;
  paid?: boolean;
  ts?: string;
  [key: string]: unknown;
}

const DEFAULT_EVENT_NAMES = [
  "order.confirmed",
  "order.delivered",
  "order.cancelled",
  "payment.updated",
  "integration.updated",
  "crm.lead.created",
  "crm.lead.updated",
  "crm.lead.won",
  "crm.lead.lost",
];

/**
 * Opens an authenticated Server-Sent Events subscription to `/api/events/stream`
 * and forwards matching server events cleanly without aggressive polling.
 */
export function useServerEvents({
  enabled = true,
  events = DEFAULT_EVENT_NAMES,
  onEvent,
}: {
  enabled?: boolean;
  events?: string[];
  onEvent: (event: StocklyServerEvent) => void;
}): void {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const eventKey = events.join(",");

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof EventSource === "undefined") {
      return;
    }

    const source = new EventSource("/api/events/stream");
    const eventNames = eventKey ? eventKey.split(",") : DEFAULT_EVENT_NAMES;

    const listeners: Array<[string, (e: Event) => void]> = [];
    for (const name of eventNames) {
      const handler = (raw: Event) => {
        const msg = raw as MessageEvent<string>;
        if (!msg.data) return;
        try {
          const parsed = JSON.parse(msg.data) as StocklyServerEvent;
          onEventRef.current({ ...parsed, type: parsed.type || name });
        } catch {
          // Ignore invalid JSON payloads
        }
      };
      source.addEventListener(name, handler);
      listeners.push([name, handler]);
    }

    return () => {
      for (const [name, handler] of listeners) {
        source.removeEventListener(name, handler);
      }
      source.close();
    };
  }, [enabled, eventKey]);
}
