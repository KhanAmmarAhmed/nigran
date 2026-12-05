import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("h-11 w-full rounded-xl border border-line bg-ink/70 px-4 text-sm text-paper placeholder:text-mist/60 focus:border-signal focus:outline-none", className)} {...props} />;
}
