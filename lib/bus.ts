// In-process pub/sub for live updates (Server-Sent Events). One Node process
// serves the demo; a multi-instance deployment would swap this for Redis/pub-sub.
import { EventEmitter } from "node:events";
import type { LiveEvent } from "./types";

const g = globalThis as unknown as { __ptbus?: EventEmitter };
export const bus = (g.__ptbus ??= Object.assign(new EventEmitter(), {})).setMaxListeners(500);

export function publish(e: LiveEvent) {
  bus.emit("event", e);
}
