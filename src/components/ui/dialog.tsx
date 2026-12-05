import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "framer-motion";
import { LuX } from "react-icons/lu";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/** Modal built on the native <dialog>, which provides focus trapping and Escape. */
export function Dialog({ title, onClose, children, className }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={cn("m-auto w-[min(92vw,28rem)] bg-transparent p-0 text-paper backdrop:bg-black/70 backdrop:backdrop-blur-sm", className)}
    >
      <motion.div initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: "spring", damping: 24, stiffness: 300 }} className="rounded-2xl border border-line bg-panel p-5">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><LuX /></Button>
        </div>
        {children}
      </motion.div>
    </dialog>
  );
}
