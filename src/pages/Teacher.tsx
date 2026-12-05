import { useEffect, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { LuLogOut, LuShieldCheck } from "react-icons/lu";
import { Dashboard } from "@/components/Dashboard";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTeacherRoom } from "@/lib/useTeacherRoom";

function Room({ onExit }: { onExit: () => void }) {
  const room = useTeacherRoom(onExit);
  return (
    <Dashboard
      room={room}
      notice={room.error && <p role="alert" className="mb-4 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">{room.error}</p>}
      actions={<Button variant="danger" onClick={onExit}><LuLogOut />End session</Button>}
    />
  );
}

export default function Teacher() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/session")
      .then((r) => alive && setAuthed(r.ok))
      .catch(() => alive && setAuthed(false));
    return () => { alive = false; };
  }, []);

  const exit = () => {
    fetch("/api/logout", { method: "POST" }).catch(() => {});
    setAuthed(false);
  };
  if (authed === null) return <div className="grid-bg min-h-screen" />;
  if (authed) return <Room onExit={exit} />;

  const login = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Sign in failed");
      setPassword("");
      setAuthed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach the server");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid-bg flex min-h-screen flex-col px-4 py-5 sm:px-8">
      <Logo />
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="m-auto w-full max-w-sm">
        <Card className="p-7">
          <LuShieldCheck className="mb-4 size-9 text-signal" />
          <h1 className="text-2xl font-bold">Teacher sign in</h1>
          <p className="mt-1 mb-5 text-sm text-mist">A new room opens after you sign in.</p>
          <form onSubmit={login} className="space-y-3">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Teacher password" aria-label="Teacher password" autoComplete="current-password" required />
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Button type="submit" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Open classroom"}</Button>
          </form>
        </Card>
      </motion.div>
    </div>
  );
}
