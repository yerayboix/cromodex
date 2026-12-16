"use client";

import { cn } from "cn";

import { MiniCard } from "@/components/cards";

/**
 * One of your repeats as a small tappable card, with how many copies are
 * left to use, an optional green dot and an optional line under it. Used to
 * pick repeats when offering or publishing without typing codes.
 */
export function RepeatChip({
  code,
  count,
  label,
  note,
  dot = false,
  selected = false,
  disabled = false,
  onClick,
}: {
  code: string;
  count: number;
  /** Accessible name of the button. */
  label: string;
  /** Short line under the card, such as "en la mesa". */
  note?: string;
  dot?: boolean;
  selected?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <li className="shrink-0">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={selected || undefined}
        className="relative flex flex-col items-center gap-1 transition-[opacity,scale] active:scale-[0.94] disabled:opacity-40"
      >
        <MiniCard
          code={code}
          className={cn(selected && "outline-2 outline-offset-2 outline-ok")}
        />
        {dot && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -left-1 size-3 rounded-full border-2 border-parchment bg-ok"
          />
        )}
        {note && (
          <span aria-hidden="true" className="text-[10px] leading-none font-bold text-muted-ink">
            {note}
          </span>
        )}
        <span
          aria-hidden="true"
          className="absolute -top-2 -right-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-parchment bg-ink px-1 text-[10px] font-black text-parchment"
        >
          ×{Math.max(0, count)}
        </span>
      </button>
    </li>
  );
}

/** The scrolling row that holds the chips, bleeding to the form's edges. */
export function RepeatRow({
  children,
  className,
}: {
  children: React.ReactNode;
  /** Desktop margins matching the form's padding. */
  className?: string;
}) {
  return (
    <ul
      className={cn(
        "-mx-5 flex gap-3 overflow-x-auto px-5 pt-2 pb-1 lg:flex-wrap lg:overflow-visible",
        className ?? "lg:-mx-5.5 lg:px-5.5",
      )}
    >
      {children}
    </ul>
  );
}
