import { useCallback, useRef, useState } from "react";
import type { Command, LogEntry } from "./types";

export function useLog() {
  const [log, setLog] = useState<LogEntry[]>([]);
  const next = useRef(0);
  const add = useCallback((text: string) => {
    const entry = { id: ++next.current, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), text };
    setLog((l) => [entry, ...l].slice(0, 100));
  }, []);
  return [log, add] as const;
}

export const describe = (c: Command) =>
  c.kind === "message" ? `Message: "${c.text}"` : c.kind === "lock" ? (c.on ? "Focus lock on" : "Focus lock off") : c.kind === "link" ? `Link sent: ${c.url}` : "";
