import { useCallback, useEffect, useState } from "react";
import { describe, useLog } from "./useLog";
import type { Classroom, Command, Student } from "./types";

const NAMES = ["Ayesha", "Bilal", "Hamza", "Fatima", "Usman", "Zainab", "Daniyal", "Maryam"];
const TASKS = ["Essay draft", "Algebra practice", "Library catalogue", "Science notes", "Python lesson", "History reading", "Spreadsheet lab", "Poster design"];
const HUES = [160, 215, 35, 280, 190, 10, 120, 330];

function draw(ctx: CanvasRenderingContext2D, i: number, t: number) {
  const hue = HUES[i];
  ctx.fillStyle = `hsl(${hue} 30% 12%)`; ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = `hsl(${hue} 25% 20%)`; ctx.fillRect(0, 0, 640, 34); ctx.fillRect(0, 34, 130, 326);
  ctx.fillStyle = "#f4f7f6"; ctx.fillRect(150, 54, 470, 286);
  ctx.fillStyle = "#16201e"; ctx.font = "bold 26px system-ui"; ctx.fillText(TASKS[i], 174, 96);
  ctx.fillStyle = "#fff"; ctx.font = "14px system-ui"; ctx.fillText("Demo screen (simulated)", 14, 22);
  for (let r = 0; r < 8; r++) {
    const width = 220 + ((r * 67 + i * 41) % 200);
    ctx.fillStyle = "#c3d0cc";
    ctx.fillRect(174, 120 + r * 25, r === 7 ? (t * 4 + i * 30) % width : width, 9);
    ctx.fillStyle = `hsl(${hue} 40% 45%)`; if (r < 6) ctx.fillRect(16, 56 + r * 30, 80 + ((r * 23) % 30), 8);
  }
}

/** A classroom of animated canvases, so the interface can be tried without a server. */
export function useDemoRoom(): Classroom & { notes: string } {
  const [students, setStudents] = useState<Student[]>([]);
  const [log, addLog] = useLog();
  const [notes, setNotes] = useState("");

  useEffect(() => {
    const canvases = NAMES.map(() => Object.assign(document.createElement("canvas"), { width: 640, height: 360 }));
    let t = 0;
    const paint = () => { t++; canvases.forEach((c, i) => draw(c.getContext("2d")!, i, t)); };
    paint();
    const streams = canvases.map((c) => c.captureStream(5));
    const timer = setInterval(paint, 200);
    setStudents(NAMES.map((name, i) => ({ id: `demo-${i}`, name, stream: streams[i], sharing: i !== 6, hidden: i === 4, locked: false, surface: "monitor" })));
    addLog("Demo classroom opened");
    return () => { clearInterval(timer); streams.forEach((s) => s.getTracks().forEach((tr) => tr.stop())); };
  }, [addLog]);

  const command = useCallback((ids: string[], c: Command) => {
    if (c.kind === "quality") return;
    if (c.kind === "lock") setStudents((all) => all.map((s) => (ids.includes(s.id) ? { ...s, locked: c.on } : s)));
    addLog(`${describe(c)} → ${ids.length} student${ids.length > 1 ? "s" : ""}`);
    setNotes("Simulated: no real device received this.");
  }, [addLog]);
  const remove = useCallback((id: string) => { setStudents((all) => all.filter((s) => s.id !== id)); addLog("Student removed"); }, [addLog]);

  return { code: "DEMO42", students, log, command, remove, notes };
}
