"use client";

import { ChevronLeft, X } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { paths } from "@/lib/paths";

/*
 * The board filter lives in the URL (?filter=missing) while you are on the
 * board. Opening a card leaves that URL, so the last filter is remembered
 * here (per collection, for the browser session): the board keeps showing
 * it behind the card, and "‹ Mesa" goes back to it.
 */

export type BoardFilter = "missing" | "chrome" | "sets";

export function parseBoardFilter(value: string | null | undefined): BoardFilter | null {
  return value === "missing" || value === "chrome" || value === "sets" ? value : null;
}

const KEY = "cromodex:board-filter:";
const memory = new Map<string, BoardFilter | null>();
const listeners = new Set<() => void>();

function read(slug: string): BoardFilter | null {
  if (memory.has(slug)) return memory.get(slug) ?? null;
  let stored: BoardFilter | null = null;
  try {
    stored = parseBoardFilter(sessionStorage.getItem(KEY + slug));
  } catch {
    // Private mode or blocked storage: remember for this page only.
  }
  memory.set(slug, stored);
  return stored;
}

export function rememberBoardFilter(slug: string, filter: BoardFilter | null) {
  if (read(slug) === filter) return;
  memory.set(slug, filter);
  try {
    if (filter) sessionStorage.setItem(KEY + slug, filter);
    else sessionStorage.removeItem(KEY + slug);
  } catch {
    // See read().
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The last filter used on the board; null on the server and at first paint. */
export function useRememberedBoardFilter(slug: string): BoardFilter | null {
  return useSyncExternalStore(
    subscribe,
    () => read(slug),
    () => null,
  );
}

/** "‹ Mesa" on phones, a close cross on desktop: back to the filtered board. */
export function BackToBoard({ slug }: { slug: string }) {
  const filter = useRememberedBoardFilter(slug);
  const href = filter ? paths.boardFilter(slug, filter) : paths.board(slug);
  return (
    <>
      <Link
        href={href}
        className="flex h-11 items-center gap-1 pr-3 pl-2 text-base font-bold lg:hidden"
      >
        <ChevronLeft className="size-[22px]" strokeWidth={2.4} />
        Mesa
      </Link>
      <Link
        href={href}
        aria-label="Cerrar y volver a la mesa"
        className="-ml-2.5 hidden size-10 items-center justify-center lg:flex"
      >
        <X className="size-[22px]" strokeWidth={2.4} />
      </Link>
    </>
  );
}
