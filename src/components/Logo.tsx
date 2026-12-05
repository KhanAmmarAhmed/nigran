export function Logo() {
  return (
    <a href="#/" className="flex items-center gap-2.5 font-[family-name:var(--font-display)] text-lg font-bold">
      <span className="grid size-8 grid-cols-2 gap-0.5 rounded-lg border border-signal/40 bg-signal/10 p-1.5" aria-hidden>
        <i className="rounded-[2px] bg-signal" /><i className="rounded-[2px] bg-signal/40" />
        <i className="rounded-[2px] bg-signal/40" /><i className="rounded-[2px] bg-signal" />
      </span>
      Nigraan
    </a>
  );
}
