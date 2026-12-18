"use client";

import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { Children, useLayoutEffect, useRef, useState } from "react";

/**
 * A grid that starts with one row (as many items as fit across, never
 * fewer than `minVisible`) and a button to show the rest. The row length
 * comes from the grid's own columns, so it follows the screen width.
 */
export function CollapsibleGrid({
  className,
  minVisible = 0,
  noun,
  children,
}: {
  /** Grid classes (columns, gaps) of the list. */
  className: string;
  /** Items always shown, such as the ones that need an action. */
  minVisible?: number;
  /** "carta"/"cartas", for "Ver 12 cartas más". */
  noun: { one: string; many: string };
  children: React.ReactNode;
}) {
  const items = Children.toArray(children);
  const list = useRef<HTMLUListElement>(null);
  const [columns, setColumns] = useState(2);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const ul = list.current;
    if (!ul) return;
    const measure = () => {
      const count = getComputedStyle(ul).gridTemplateColumns.split(" ").filter(Boolean).length;
      setColumns(Math.max(1, count));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(ul);
    return () => observer.disconnect();
  }, []);

  const visible = Math.max(columns, minVisible);
  const hidden = Math.max(0, items.length - visible);
  const shown = open ? items : items.slice(0, visible);

  return (
    <div className="flex flex-col gap-2 lg:gap-3">
      <ul ref={list} className={className}>
        {shown}
      </ul>
      {(hidden > 0 || open) && items.length > visible && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex h-10 items-center justify-center gap-1.5 self-center rounded-full border-[1.5px] border-outline px-4 text-sm font-bold text-parchment hover:bg-parchment/5"
        >
          {open ? "Ver menos" : `Ver ${hidden} ${hidden === 1 ? noun.one : noun.many} más`}
          <ChevronDown
            aria-hidden="true"
            className={cn("size-4 transition-transform", open && "rotate-180")}
            strokeWidth={2.6}
          />
        </button>
      )}
    </div>
  );
}
