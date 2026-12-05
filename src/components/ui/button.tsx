import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40",
  {
    variants: {
      variant: {
        default: "bg-signal text-ink hover:brightness-110 shadow-[0_8px_30px_-10px_var(--color-signal)]",
        outline: "border border-line bg-panel/60 text-paper hover:border-mist",
        ghost: "text-mist hover:bg-panel hover:text-paper",
        danger: "border border-danger/40 text-danger hover:bg-danger/10",
      },
      size: { sm: "h-9 px-3 text-sm", default: "h-11 px-5 text-sm", lg: "h-13 px-7 text-base", icon: "size-9" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({ className, variant, size, ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button type="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
