"use client";

import { createContext, use } from "react";

import { type CardInfo, cardInfo } from "@/lib/collections";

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
