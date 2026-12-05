import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LuExternalLink, LuEye, LuLock, LuMessageSquare, LuMonitorUp } from "react-icons/lu";
import { Logo } from "@/components/Logo";
import { Video } from "@/components/Video";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getIceServers, openSocket, signalQueue, type SignalPayload } from "@/lib/rtc";
import type { Command } from "@/lib/types";

type Item = { id: number; kind: "message" | "link"; value: string };
type Session = { send: (m: object) => void; sender: RTCRtpSender; end: (reason?: string) => void };
type StudentWsMsg =
  | { type: "joined"; id: string }
  | { type: "signal"; data: SignalPayload }
  | { type: "command"; command: Command }
  | { type: "room-closed"; reason?: string }
  | { type: "error"; message?: string };

const capture = () => navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 15 }, width: { max: 1920 } }, audio: false });
const surfaceOf = (t: MediaStreamTrack) => (t.getSettings() as { displaySurface?: string }).displaySurface;

async function setQuality(sender: RTCRtpSender, level: "low" | "high") {
  const p = sender.getParameters();
  if (!p.encodings?.length) return;
  Object.assign(p.encodings[0], level === "high" ? { maxBitrate: 2_000_000, maxFramerate: 15, scaleResolutionDownBy: 1 } : { maxBitrate: 250_000, maxFramerate: 5, scaleResolutionDownBy: 2 });
  await sender.setParameters(p).catch(() => {});
}

export default function Student() {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<"form" | "connecting" | "joined">("form");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [locked, setLocked] = useState(false);
  const [inbox, setInbox] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const session = useRef<Session | null>(null);
  const media = useRef<MediaStream | null>(null);
  const counter = useRef(0);
  const mounted = useRef(true);
  const leaveLockBtn = useRef<HTMLButtonElement>(null);
  const prevFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      session.current?.end();
      media.current?.getTracks().forEach((t) => t.stop());
      media.current = null;
    };
  }, []);

  useEffect(() => {
    if (locked) {
      prevFocus.current = document.activeElement as HTMLElement | null;
      leaveLockBtn.current?.focus();
    } else if (prevFocus.current) {
      prevFocus.current.focus();
      prevFocus.current = null;
    }
  }, [locked]);

  const watch = (s: MediaStream) => {
    media.current = s;
    setStream(s);
    s.getVideoTracks()[0].onended = () => stopSharing();
  };
  const stopSharing = () => {
    media.current?.getTracks().forEach((t) => t.stop());
    media.current = null;
    setStream(null);
    session.current?.send({ type: "status", status: "stopped" });
  };
  const shareAgain = async () => {
    try {
      const s = await capture();
      if (!session.current) return s.getTracks().forEach((t) => t.stop());
      watch(s);
      const track = s.getVideoTracks()[0];
      await session.current.sender.replaceTrack(track);
      session.current.send({ type: "status", status: "sharing", surface: surfaceOf(track) });
    } catch {
      setError("Screen sharing was not allowed.");
    }
  };

  const join = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const cleanCode = code.trim().toUpperCase();
    const cleanName = name.trim();
    if (!cleanName) return setError("Enter your name (max 40 characters).");
    if (!navigator.mediaDevices?.getDisplayMedia) return setError("This browser cannot share the screen. Use Chrome or Edge on a computer or Chromebook, over HTTPS.");
    let screen = media.current?.getVideoTracks()[0]?.readyState === "live" ? media.current : null;
    if (!screen) {
      try {
        screen = await capture(); // must run directly after the click
      } catch {
        return setError("Screen sharing was not allowed, so you have not joined.");
      }
      media.current = screen;
      screen.getVideoTracks()[0].onended = () => {
        if (session.current) stopSharing();
        else { media.current = null; setStream(null); }
      };
    }
    setPhase("connecting");
    let iceServers: RTCIceServer[];
    try {
      iceServers = await getIceServers(cleanCode);
    } catch (err) {
      if (!mounted.current) {
        screen.getTracks().forEach((t) => t.stop());
        media.current = null;
        return;
      }
      setPhase("form");
      setError(err instanceof Error ? err.message : "Could not connect to server.");
      return;
    }
    if (!mounted.current) {
      screen.getTracks().forEach((t) => t.stop());
      media.current = null;
      return;
    }
    watch(screen);
    const track = screen.getVideoTracks()[0];
    const pc = new RTCPeerConnection({ iceServers });
    const sender = pc.addTrack(track, screen);
    const signal = signalQueue(pc);
    let ended = false;
    let joinedOnce = false;

    const end = (reason = "", keepMedia = false) => {
      if (ended) return;
      ended = true;
      session.current = null;
      socket.ws.close();
      pc.close();
      if (!keepMedia) {
        media.current?.getTracks().forEach((t) => t.stop());
        media.current = null;
      }
      document.removeEventListener("visibilitychange", visibility);
      setStream(null);
      setLocked(false);
      setInbox([]);
      setPhase("form");
      setError(reason);
    };
    const checkState = () => {
      if (ended || !mounted.current) return;
      if (pc.connectionState === "failed" || pc.iceConnectionState === "failed") {
        setError("Video connection failed. Check your network or ask your teacher about TURN settings.");
      } else if (pc.connectionState === "connected" || pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
        setError("");
      }
    };
    pc.onconnectionstatechange = checkState;
    pc.oniceconnectionstatechange = checkState;
    const visibility = () => socket.send({ type: "status", status: document.hidden ? "hidden" : "visible" });
    const run = (c: Command) => {
      if (c.kind === "lock") setLocked(c.on);
      else if (c.kind === "quality") setQuality(sender, c.level);
      else setInbox((list) => [{ id: ++counter.current, kind: c.kind, value: c.kind === "link" ? c.url : c.text }, ...list].slice(0, 20));
    };

    const socket = openSocket<StudentWsMsg>(
      async (m) => {
        if (m.type === "joined") {
          joinedOnce = true;
          setPhase("joined");
          socket.send({ type: "status", status: "sharing", surface: surfaceOf(track) });
          pc.onicecandidate = (ev) => ev.candidate && socket.send({ type: "signal", data: { candidate: ev.candidate } });
          await pc.setLocalDescription(await pc.createOffer());
          socket.send({ type: "signal", data: { description: pc.localDescription } });
          await setQuality(sender, "low");
        } else if (m.type === "signal") signal(m.data);
        else if (m.type === "command") run(m.command);
        else if (m.type === "room-closed") end(m.reason, false);
        else if (m.type === "error") end(m.message, !joinedOnce);
      },
      () => end("Disconnected from the server.", !joinedOnce),
    );
    socket.ws.onopen = () => socket.send({ type: "join", code: cleanCode, name: cleanName, consent });
    document.addEventListener("visibilitychange", visibility);
    session.current = { send: socket.send, sender, end };
  };

  const leave = () => session.current?.end();

  return (
    <div className="grid-bg flex min-h-screen flex-col px-4 py-5 sm:px-8">
      <div inert={locked} className="flex flex-1 flex-col">
        <Logo />
        {phase !== "joined" ? (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="m-auto w-full max-w-md py-8">
            <Card className="p-7">
              <LuMonitorUp className="mb-4 size-9 text-signal" />
              <h1 className="text-2xl font-bold">Join your class</h1>
              <p className="mt-1 mb-5 text-sm text-mist">Enter the code your teacher shows you.</p>
              <form onSubmit={join} className="space-y-3">
                <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ROOM CODE" aria-label="Room code" maxLength={6} minLength={6} required className="text-center font-mono text-xl tracking-[0.4em]" />
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={40} required />
                <label className="flex gap-3 rounded-xl border border-line p-3 text-sm text-mist">
                  <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required className="mt-1 accent-signal" />
                  I understand that my teacher will see what I share, live, until I stop or leave. Nigraan does not record it.
                </label>
                {error && <p role="alert" className="text-sm text-danger">{error}</p>}
                <Button type="submit" className="w-full" disabled={!consent || phase === "connecting"}>{phase === "connecting" ? "Connecting…" : "Choose screen and join"}</Button>
              </form>
            </Card>
          </motion.div>
        ) : (
          <main className="mx-auto mt-8 w-full max-w-3xl space-y-4">
            <div role="status" className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${stream ? "border-signal/50 bg-signal/10" : "border-amber/50 bg-amber/10"}`}>
              <p className="flex items-center gap-3 font-semibold"><LuEye className="size-5" />{stream ? "Your teacher can see your shared screen" : "Sharing is stopped"}</p>
              <div className="flex gap-2">
                {stream ? <Button variant="outline" size="sm" onClick={stopSharing}>Stop sharing</Button> : <Button size="sm" onClick={shareAgain}>Share again</Button>}
                <Button variant="danger" size="sm" onClick={leave}>Leave</Button>
              </div>
            </div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            {stream && <Card className="aspect-video overflow-hidden"><Video stream={stream} label="Preview of what you are sharing" /></Card>}
            <Card className="p-4">
              <h2 className="mb-3 font-semibold">From your teacher</h2>
              {inbox.length === 0 && <p className="text-sm text-mist">Messages and links appear here. Keep this tab open.</p>}
              <ul className="space-y-2">
                <AnimatePresence initial={false}>
                  {inbox.map((i) => (
                    <motion.li key={i.id} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3 rounded-xl border border-line p-3 text-sm">
                      {i.kind === "link" ? <LuExternalLink className="mt-0.5 shrink-0 text-signal" /> : <LuMessageSquare className="mt-0.5 shrink-0 text-signal" />}
                      {i.kind === "link" ? <a href={i.value} target="_blank" rel="noopener noreferrer" className="break-all underline">{i.value}</a> : <span className="break-words">{i.value}</span>}
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </Card>
          </main>
        )}
      </div>
      <AnimatePresence>
        {locked && (
          <motion.div role="alertdialog" aria-modal="true" aria-label="Focus lock" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-ink/97 p-6 text-center">
            <LuLock className="size-16 text-amber" />
            <h2 className="text-4xl font-bold">Eyes on your teacher</h2>
            <p className="max-w-sm text-mist">This page unlocks when your teacher releases it.</p>
            <Button ref={leaveLockBtn} variant="ghost" size="sm" onClick={leave}>Leave session</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
