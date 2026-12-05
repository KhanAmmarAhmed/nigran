import { forwardRef } from "react";
import { motion } from "framer-motion";
import { LuLock, LuLockOpen, LuMaximize2, LuMessageSquare, LuMonitorOff, LuTrash2 } from "react-icons/lu";
import type { Student } from "@/lib/types";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Video } from "./Video";

type Props = { student: Student; onFocus: () => void; onMessage: () => void; onLock: () => void; onRemove: () => void };

export const statusOf = (s: Student) =>
  !s.sharing
    ? { tone: "off" as const, text: "Not sharing" }
    : s.rtcFailed
      ? { tone: "warn" as const, text: "Connection failed" }
      : s.hidden
        ? { tone: "warn" as const, text: "Nigraan tab hidden" }
        : { tone: "live" as const, text: "Live" };

export const ScreenCard = forwardRef<HTMLDivElement, Props>(function ScreenCard({ student: s, onFocus, onMessage, onLock, onRemove }, ref) {
  const status = statusOf(s);
  return (
    <motion.div ref={ref} layout initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.92 }} whileHover={{ y: -4 }}>
      <Card className="group overflow-hidden transition-colors hover:border-signal/50">
        <button type="button" onClick={onFocus} disabled={!s.stream || !s.sharing} aria-label={`Enlarge ${s.name}'s screen`} className="relative block aspect-video w-full cursor-pointer bg-black disabled:cursor-default">
          {s.stream && s.sharing ? (
            <Video stream={s.stream} label={`${s.name}'s screen`} />
          ) : (
            <span className="flex size-full flex-col items-center justify-center gap-2 text-sm text-mist"><LuMonitorOff className="size-6" />{s.rtcFailed && s.sharing ? "Video connection failed" : "Waiting for screen"}</span>
          )}
          {s.locked && <span className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-amber px-2 py-0.5 text-xs font-bold text-ink"><LuLock />Locked</span>}
          <LuMaximize2 className="absolute top-2 right-2 size-7 rounded-lg bg-ink/80 p-1.5 opacity-0 transition group-hover:opacity-100" />
        </button>
        <div className="flex items-center justify-between gap-2 p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{s.name}</p>
            <Badge tone={status.tone} className="mt-1"><i className="size-1.5 rounded-full bg-current" />{status.text}</Badge>
          </div>
          <div className="flex shrink-0">
            <Button variant="ghost" size="icon" onClick={onMessage} aria-label={`Message ${s.name}`}><LuMessageSquare /></Button>
            <Button variant="ghost" size="icon" onClick={onLock} aria-label={`${s.locked ? "Unlock" : "Lock"} ${s.name}`}>{s.locked ? <LuLockOpen /> : <LuLock />}</Button>
            <Button variant="ghost" size="icon" onClick={onRemove} aria-label={`Remove ${s.name}`}><LuTrash2 /></Button>
          </div>
        </div>
      </Card>
    </motion.div>
  );
});
