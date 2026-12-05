import { useCallback, useEffect, useRef, useState } from "react";
import { ConfigError, getIceServers, openSocket, signalQueue, type SignalPayload } from "./rtc";
import { describe, useLog } from "./useLog";
import type { Classroom, Command, Student } from "./types";

type Peer = { pc: RTCPeerConnection; signal: (d: SignalPayload) => void };
type TeacherWsMsg =
  | { type: "room-created"; code: string }
  | { type: "student-joined"; id: string; name: string }
  | { type: "student-left"; id: string }
  | { type: "signal"; from: string; data: SignalPayload }
  | { type: "status"; from: string; status: "sharing" | "stopped" | "hidden" | "visible"; surface?: Student["surface"] }
  | { type: "error"; message: string };

export function useTeacherRoom(onAuthFail: () => void): Classroom & { error: string } {
  const [code, setCode] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [error, setError] = useState("");
  const [log, addLog] = useLog();
  const onAuthFailRef = useRef(onAuthFail);
  const sendRef = useRef<(m: object) => void>(() => {});
  const peers = useRef(new Map<string, Peer>());
  const names = useRef(new Map<string, string>());

  useEffect(() => {
    onAuthFailRef.current = onAuthFail;
  }, [onAuthFail]);

  const patch = useCallback((id: string, change: Partial<Student>) => setStudents((all) => all.map((s) => (s.id === id ? { ...s, ...change } : s))), []);

  useEffect(() => {
    let alive = true;
    let ice: RTCIceServer[] = [];
    let socket: ReturnType<typeof openSocket<TeacherWsMsg>> | undefined;
    const activePeers = peers.current;
    const drop = (id: string) => {
      activePeers.get(id)?.pc.close();
      activePeers.delete(id);
    };
    const peerFor = (id: string) => {
      let peer = activePeers.get(id);
      if (peer) return peer;
      const pc = new RTCPeerConnection({ iceServers: ice });
      pc.onicecandidate = (e) => e.candidate && socket?.send({ type: "signal", to: id, data: { candidate: e.candidate } });
      pc.ontrack = (e) => patch(id, { stream: e.streams[0] ?? new MediaStream([e.track]), sharing: true, rtcFailed: false });
      const checkState = () => {
        if (!alive) return;
        const failed = pc.connectionState === "failed" || pc.iceConnectionState === "failed";
        const connected = pc.connectionState === "connected" || pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed";
        if (failed) {
          patch(id, { rtcFailed: true });
          addLog(`Video connection failed for ${names.current.get(id) ?? "student"}`);
        } else if (connected) {
          patch(id, { rtcFailed: false });
        }
      };
      pc.onconnectionstatechange = checkState;
      pc.oniceconnectionstatechange = checkState;
      const signal = signalQueue(pc, async () => {
        await pc.setLocalDescription(await pc.createAnswer());
        socket?.send({ type: "signal", to: id, data: { description: pc.localDescription } });
      });
      peer = { pc, signal };
      activePeers.set(id, peer);
      return peer;
    };

    getIceServers()
      .then((servers) => {
        if (!alive) return;
        ice = servers;
        socket = openSocket<TeacherWsMsg>(
          (m) => {
            if (!alive) return;
            if (m.type === "room-created") {
              setCode(m.code);
              addLog(`Room ${m.code} opened`);
            } else if (m.type === "student-joined") {
              names.current.set(m.id, m.name);
              setStudents((all) => [...all, { id: m.id, name: m.name, stream: null, sharing: false, hidden: false, locked: false }]);
              addLog(`${m.name} joined`);
            } else if (m.type === "student-left") {
              drop(m.id);
              setStudents((all) => all.filter((s) => s.id !== m.id));
              addLog(`${names.current.get(m.id)} left`);
              names.current.delete(m.id);
            } else if (m.type === "signal") peerFor(m.from).signal(m.data);
            else if (m.type === "status") {
              if (m.status === "sharing" || m.status === "stopped") {
                patch(m.from, { sharing: m.status === "sharing", ...(m.status === "stopped" && { rtcFailed: false }), ...(m.surface && { surface: m.surface }) });
                addLog(`${names.current.get(m.from)} ${m.status === "sharing" ? "is sharing" : "stopped sharing"}`);
              } else patch(m.from, { hidden: m.status === "hidden" });
            } else if (m.type === "error") {
              if (m.message === "auth") onAuthFailRef.current();
              else setError(m.message);
            }
          },
          () => alive && setError("Connection to the server was lost. Reload to open a new room."),
        );
        socket.ws.onopen = () => socket?.send({ type: "create-room" });
        sendRef.current = socket.send;
      })
      .catch((err) => {
        if (!alive) return;
        if (err instanceof ConfigError && err.status === 401) onAuthFailRef.current();
        else setError(err instanceof Error ? err.message : "Could not reach the server.");
      });

    return () => {
      alive = false;
      socket?.ws.close();
      [...activePeers.keys()].forEach(drop);
      setStudents([]);
    };
  }, [addLog, patch]);

  const command = useCallback(
    (ids: string[], c: Command) => {
      ids.forEach((id) => sendRef.current({ type: "command", to: id, command: c }));
      if (c.kind === "lock") ids.forEach((id) => patch(id, { locked: c.on }));
      if (c.kind !== "quality") addLog(`${describe(c)} → ${ids.length === 1 ? names.current.get(ids[0]) : `${ids.length} students`}`);
    },
    [addLog, patch],
  );
  const remove = useCallback((id: string) => sendRef.current({ type: "kick", to: id }), []);

  return { code, students, log, command, remove, error };
}
