"use client";

import { createContext, use, useEffect, useState } from "react";

import { type CardInfo, cardInfo, collectionTradeWindow } from "@/lib/collections";
import { type TradeWindowState, tradeWindowState } from "@/lib/trade-window";

/**
 * The collection being viewed, so card components can tell which cards are
 * chrome or pieces of a set without every caller passing the slug.
 */
const CollectionContext = createContext("");

export function CollectionProvider({
  slug,
  children,
}: {
  slug: string;
  children: React.ReactNode;
}) {
  return <CollectionContext value={slug}>{children}</CollectionContext>;
}

export function useCollectionSlug() {
  return use(CollectionContext);
}

/** How to draw `code` in the current collection. */
export function useCardInfo(code: string): CardInfo {
  return cardInfo(use(CollectionContext), code);
}

/**
 * The current collection's trade window, kept up to date on the clock.
 * Null until mounted: the time is the viewer's, never the prerender's.
 */
export function useTradeWindow(): TradeWindowState | null {
  const slug = use(CollectionContext);
  const [state, setState] = useState<TradeWindowState | null>(null);
  useEffect(() => {
    const window = collectionTradeWindow(slug);
    const update = () => setState(tradeWindowState(window));
    update();
    const timer = setInterval(update, 30_000);
    return () => clearInterval(timer);
  }, [slug]);
  return state;
}
