import { Dashboard } from "@/components/Dashboard";
import { useDemoRoom } from "@/lib/useDemoRoom";

export default function Demo() {
  const room = useDemoRoom();
  return (
    <Dashboard
      room={room}
      notice={<p role="status" className="mb-4 rounded-xl border border-amber/40 bg-amber/10 p-3 text-sm text-amber">Demo mode: these names and screens are made up. {room.notes}</p>}
    />
  );
}
