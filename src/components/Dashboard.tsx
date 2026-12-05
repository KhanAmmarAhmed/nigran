import { useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LuActivity, LuCopy, LuLink, LuLock, LuLockOpen, LuMessageSquare, LuSearch, LuUsers } from "react-icons/lu";
import type { Classroom, Student } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Logo } from "./Logo";
import { ScreenCard, statusOf } from "./ScreenCard";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Dialog } from "./ui/dialog";
import { Input } from "./ui/input";
import { Video } from "./Video";

type Compose = { kind: "message" | "link"; ids: string[]; to: string };
const SIZES = { S: "13rem", M: "18rem", L: "26rem" } as const;
const FILTERS = ["All", "Live", "Attention"] as const;

export function Dashboard({ room, notice, actions }: { room: Classroom; notice?: ReactNode; actions?: ReactNode }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [size, setSize] = useState<keyof typeof SIZES>("M");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [compose, setCompose] = useState<Compose | null>(null);
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);

  const live = room.students.filter((s) => s.sharing).length;
  const shown = room.students.filter(
    (s) => s.name.toLowerCase().includes(query.toLowerCase()) && (filter === "All" || (filter === "Live" ? s.sharing && !s.hidden : !s.sharing || s.hidden)),
  );
  const focused = room.students.find((s) => s.id === focusId);
  const allIds = room.students.map((s) => s.id);
  const allLocked = allIds.length > 0 && room.students.every((s) => s.locked);

  const openFocus = (s: Student) => { setFocusId(s.id); room.command([s.id], { kind: "quality", level: "high" }); };
  const closeFocus = () => { if (focused) room.command([focused.id], { kind: "quality", level: "low" }); setFocusId(null); };
  const openCompose = (c: Compose) => { setText(""); setCompose(c); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!compose || !text.trim()) return;
    if (compose.kind === "message") room.command(compose.ids, { kind: "message", text: text.trim() });
    else room.command(compose.ids, { kind: "link", url: /^https?:\/\//i.test(text) ? text.trim() : `https://${text.trim()}` });
    setCompose(null);
  };

  return (
    <div className="grid-bg min-h-screen">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-8">
        <Logo />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => navigator.clipboard?.writeText(room.code).then(() => setCopied(true))} aria-label="Copy room code">
            <span className="text-mist">Room</span>
            <span className="font-mono text-lg tracking-[0.25em] text-signal">{room.code || "······"}</span>
            <LuCopy />{copied && <span className="text-xs text-mist">Copied</span>}
          </Button>
          {actions}
        </div>
      </header>

      <main className="mx-auto max-w-[100rem] px-4 py-6 sm:px-8">
        {notice}
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">Classroom</h1>
            <p className="mt-1 flex items-center gap-2 text-sm text-mist"><LuUsers />{room.students.length} joined · {live} sharing</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!allIds.length} onClick={() => openCompose({ kind: "message", ids: allIds, to: "everyone" })}><LuMessageSquare />Message all</Button>
            <Button variant="outline" disabled={!allIds.length} onClick={() => openCompose({ kind: "link", ids: allIds, to: "everyone" })}><LuLink />Send link</Button>
            <Button disabled={!allIds.length} onClick={() => room.command(allIds, { kind: "lock", on: !allLocked })}>{allLocked ? <LuLockOpen /> : <LuLock />}{allLocked ? "Unlock all" : "Lock all"}</Button>
          </div>
        </div>

        <div className="mb-5 flex flex-wrap items-center gap-3">
          <label className="relative w-full sm:w-64">
            <LuSearch className="absolute top-3.5 left-3.5 text-mist" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search students" aria-label="Search students" className="pl-10" />
          </label>
          {[{ items: FILTERS, value: filter, set: setFilter, id: "filter" }, { items: Object.keys(SIZES), value: size, set: setSize, id: "size" }].map((g) => (
            <div key={g.id} className="flex rounded-xl border border-line bg-panel/60 p-1">
              {g.items.map((item) => (
                <button key={item} type="button" aria-pressed={g.value === item} onClick={() => (g.set as (v: string) => void)(item)} className={cn("relative cursor-pointer px-3.5 py-1.5 text-sm font-medium", g.value === item ? "text-ink" : "text-mist")}>
                  {g.value === item && <motion.span layoutId={g.id} className="absolute inset-0 rounded-lg bg-signal" />}
                  <span className="relative">{item}</span>
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className="grid gap-6 xl:grid-cols-[1fr_19rem]">
          <section aria-label="Student screens">
            {shown.length === 0 ? (
              <Card className="flex min-h-72 flex-col items-center justify-center gap-3 border-dashed p-8 text-center">
                <LuUsers className="size-9 text-signal" />
                <h2 className="text-xl font-semibold">{room.students.length ? "No student matches this view" : "Waiting for students"}</h2>
                <p className="max-w-sm text-sm text-mist">{room.students.length ? "Change the search or filter." : `Ask students to open this site, choose Join, and enter ${room.code || "the room code"}.`}</p>
              </Card>
            ) : (
              <motion.div layout className="grid gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${SIZES[size]}, 100%), 1fr))` }}>
                <AnimatePresence mode="popLayout">
                  {shown.map((s) => (
                    <ScreenCard key={s.id} student={s} onFocus={() => openFocus(s)} onMessage={() => openCompose({ kind: "message", ids: [s.id], to: s.name })} onLock={() => room.command([s.id], { kind: "lock", on: !s.locked })} onRemove={() => confirm(`Remove ${s.name} from the room?`) && room.remove(s.id)} />
                  ))}
                </AnimatePresence>
              </motion.div>
            )}
          </section>
          <Card className="h-fit p-4">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><LuActivity className="text-signal" />Activity</h2>
            <ul className="max-h-[28rem] space-y-3 overflow-auto text-sm" aria-live="polite">
              {room.log.length === 0 && <li className="text-mist">Nothing yet.</li>}
              <AnimatePresence initial={false}>
                {room.log.map((e) => (
                  <motion.li key={e.id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} className="flex gap-3">
                    <time className="shrink-0 font-mono text-xs leading-5 text-mist">{e.time}</time><span className="break-words">{e.text}</span>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </Card>
        </div>
      </main>

      {focused?.stream && focused.sharing && (
        <Dialog title={`${focused.name}'s screen`} onClose={closeFocus} className="w-[min(96vw,72rem)]">
          <div className="aspect-video overflow-hidden rounded-xl"><Video stream={focused.stream} label={`${focused.name}'s screen, enlarged`} /></div>
          <div className="mt-3 flex items-center justify-between">
            <Badge tone={statusOf(focused).tone}>{statusOf(focused).text}</Badge>
            {focused.surface && <span className="text-sm text-mist">Sharing: {focused.surface === "monitor" ? "entire screen" : focused.surface === "window" ? "one window" : "one tab"}</span>}
          </div>
        </Dialog>
      )}
      {compose && (
        <Dialog title={`${compose.kind === "message" ? "Message" : "Send link to"} ${compose.to}`} onClose={() => setCompose(null)}>
          <form onSubmit={submit} className="space-y-3">
            <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={compose.kind === "message" ? 500 : 1900} placeholder={compose.kind === "message" ? "Please save your work" : "https://example.com"} aria-label={compose.kind} />
            <Button type="submit" className="w-full" disabled={!text.trim()}>Send</Button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
