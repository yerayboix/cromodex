import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { albumStatus, joinCodes } from "@/components/card-utils";
import { MiniCard } from "@/components/cards";
import { CollapsibleGrid } from "@/components/collapsible-grid";
import { ExpiryTag } from "@/components/expiry-tag";
import { SwapIcon } from "@/components/icons";
import { SectionPage, SectionSkeleton } from "@/components/section-page";
import { TradeWindowNotice } from "@/components/trade-window-notice";
import { getCurrentUser } from "@/lib/auth";
import { sinceLabel } from "@/lib/format";
import { paths } from "@/lib/paths";
import { getAlbumCodes } from "@/server/album";
import { getCollection } from "@/server/collections";
import {
  getMyClosedTrades,
  getMyTrades,
  type MyTradeItem,
  type TradeView,
} from "@/server/queries";

import { cancelTradeAction, setTradeExchangedAction } from "../actions";
import { ExchangeToggle } from "./exchange-toggle";
import { tradeSides } from "./trade-status";

export const metadata: Metadata = { title: "Mis tratos" };

export default function MyTradesPage({ params }: PageProps<"/c/[slug]/trades">) {
  return (
    <SectionPage
      title="Mis tratos"
      intro="Tus cartas en la mesa, tus ofertas y tus tratos cerrados, en un solo sitio."
    >
      <TradeWindowNotice className="-mt-1 lg:-mt-3" />
      <Suspense fallback={<SectionSkeleton />}>
        <MyTradesContent params={params} />
      </Suspense>
    </SectionPage>
  );
}

async function MyTradesContent({
  params,
}: {
  params: PageProps<"/c/[slug]/trades">["params"];
}) {
  const { slug } = await params;
  const [user, collection] = await Promise.all([getCurrentUser(), getCollection(slug)]);
  const [{ myTurn, waiting, idleListings }, albumCodes, closed] = await Promise.all([
    getMyTrades(collection.id, slug, user.id),
    getAlbumCodes(user.id, collection.id),
    getMyClosedTrades(collection.id, user.id),
  ]);

  if (myTurn.length + waiting.length + idleListings.length + closed.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 py-6">
        <p className="max-w-md text-[15px] leading-normal text-muted-table">
          No tienes cartas en la mesa ni ofertas abiertas.
        </p>
        <Link href={paths.board(slug)} className="font-bold underline underline-offset-4">
          Ir a la mesa
        </Link>
      </div>
    );
  }

  // Hand-overs still to do first, then the done ones, then the cancelled.
  const toHandOver = closed.filter((t) => !t.exchangedAt && !t.cancelledAt);
  const handedOver = closed.filter((t) => t.exchangedAt);
  const cancelled = closed.filter((t) => t.cancelledAt);

  return (
    <div className="flex flex-col gap-6 lg:gap-9 motion-safe:animate-[fade-up_180ms_ease-out_backwards]">
      <div className="flex flex-col gap-5 lg:gap-8">
        <Group title={`Te toca responder (${myTurn.length})`} highlight>
          {myTurn.map((t) => (
            <OfferCard key={t.negotiationId} slug={slug} item={t} albumCodes={albumCodes} />
          ))}
        </Group>
        <Group title={`Esperando respuesta (${waiting.length})`}>
          {waiting.map((t) => (
            <OfferCard key={t.negotiationId} slug={slug} item={t} albumCodes={albumCodes} />
          ))}
        </Group>
        <Group title={`Tus cartas sin ofertas (${idleListings.length})`} compact>
          {idleListings.map((l) => (
            <li key={l.listingId}>
              <Link
                href={paths.card(slug, l.listingId)}
                aria-label={`Tu carta ${l.code}, en la mesa desde ${sinceLabel(l.createdAt)}`}
                className="flex h-full items-center gap-2.5 rounded-xl border border-line bg-parchment px-2.5 py-2 text-ink transition-transform active:scale-[0.97]"
              >
                <MiniCard code={l.code} size="sm" />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-extrabold">Tu {l.code}</span>
                  <span className="text-xs leading-tight text-muted-ink">
                    Desde {sinceLabel(l.createdAt)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </Group>
      </div>

      {closed.length > 0 && (
        <section aria-labelledby="closed-trades" className="flex flex-col gap-2 lg:gap-3">
          <div className="flex flex-col gap-0.5 px-0.5">
            <h2 id="closed-trades" className="font-display text-lg lg:text-[21px]">
              Tratos cerrados
            </h2>
            <p className="text-[13px] text-muted-table lg:text-sm">
              {toHandOver.length === 0
                ? "Ya os habéis dado todas las cartas."
                : `${toHandOver.length === 1 ? "Falta 1 entrega" : `Faltan ${toHandOver.length} entregas`}. Tu álbum se actualiza cuando marcáis las cartas como entregadas; vale con que lo marque uno de los dos.`}
            </p>
          </div>
          {/* Hand-overs to do always show; the rest wait behind a button. */}
          <CollapsibleGrid
            className={CARD_GRID}
            minVisible={toHandOver.length}
            noun={{ one: "trato", many: "tratos" }}
          >
            {[...toHandOver, ...handedOver, ...cancelled].map((t) => (
              <ClosedCard key={t.id} slug={slug} trade={t} albumCodes={albumCodes} />
            ))}
          </CollapsibleGrid>
        </section>
      )}
    </div>
  );
}

/**
 * An accepted trade as a card, like the open offers: who with, what you
 * receive and give side by side, then where the hand-over stands. Album
 * marks only while the cards are still on their way (after that they are
 * in your album anyway).
 */
function ClosedCard({
  slug,
  trade: t,
  albumCodes,
}: {
  slug: string;
  trade: TradeView;
  albumCodes: string[] | null;
}) {
  const sides = tradeSides(t);
  const { give: gave, receive: got, status } = sides;
  return (
    <li
      className={cn(
        "flex h-full flex-col gap-2.5 rounded-[14px] border px-3.5 py-3 text-ink",
        status === "cancelled"
          ? "border-dashed border-field bg-panel-2/70"
          : status === "exchanged"
            ? "border-line bg-panel-2"
            : "border-line bg-parchment",
      )}
    >
      <Link
        href={paths.trade(slug, t.id)}
        aria-label={`Trato con ${sides.otherName}: ${status === "cancelled" ? "ibas a dar" : "das"} ${joinCodes(gave)} y ${status === "cancelled" ? "a recibir" : "recibes"} ${joinCodes(got)}`}
        className={cn(
          "flex flex-col gap-2.5 transition-transform active:scale-[0.98]",
          status === "cancelled" && "opacity-60",
        )}
      >
        <span className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 flex-col">
            <span className="text-[15px] leading-tight font-extrabold">Con {sides.otherName}</span>
            <span className="text-xs text-muted-ink">
              Cerrado {sinceLabel(t.acceptedAt)}
              {status === "pending" && ", cartas en camino"}
            </span>
          </span>
          <ChevronRight
            aria-hidden="true"
            className="mt-0.5 size-[18px] shrink-0 text-muted-ink"
            strokeWidth={2.4}
          />
        </span>
        <span aria-hidden="true" className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <TradeSide
            label={status === "cancelled" ? "Ibas a recibir" : "Recibes"}
            codes={got}
            albumCodes={status === "pending" ? albumCodes : null}
          />
          <SwapIcon className="mt-4 size-5 text-muted-ink" />
          <TradeSide label={status === "cancelled" ? "Ibas a dar" : "Das"} codes={gave} />
        </span>
      </Link>
      <div className="mt-auto border-t border-line/60 pt-2">
        <ExchangeToggle
          {...sides}
          compact
          setExchanged={setTradeExchangedAction.bind(null, t.id)}
          cancel={cancelTradeAction.bind(null, t.id)}
        />
      </div>
    </li>
  );
}

/** A titled grid: offer cards, or small tiles when `compact`. */
function Group({
  title,
  highlight = false,
  compact = false,
  children,
}: {
  title: string;
  highlight?: boolean;
  compact?: boolean;
  children: React.ReactNode[];
}) {
  return (
    <section className="flex min-w-0 flex-col gap-1.5 lg:gap-2.5">
      <h2
        className={cn(
          "px-0.5 text-sm font-extrabold lg:text-[15px]",
          highlight ? "text-gold" : "text-muted-table",
        )}
      >
        {title}
      </h2>
      {children.length === 0 ? (
        <p className="px-0.5 text-[13px] text-muted-table/80">Nada por aquí.</p>
      ) : compact ? (
        // Many small tiles: one row, the rest behind a button.
        <CollapsibleGrid className={TILE_GRID} noun={{ one: "carta", many: "cartas" }}>
          {children}
        </CollapsibleGrid>
      ) : (
        <ul className={CARD_GRID}>{children}</ul>
      )}
    </section>
  );
}

const CARD_GRID = "grid grid-cols-1 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] lg:gap-3";
const TILE_GRID = "grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] lg:gap-3";

/**
 * One open offer as a small trade: what you receive (marked against your
 * album) and what you give, side by side, like on the card page.
 */
function OfferCard({
  slug,
  item: t,
  albumCodes,
}: {
  slug: string;
  item: MyTradeItem;
  albumCodes: string[] | null;
}) {
  const asOwner = t.role === "owner";
  const receive = asOwner ? t.cards : [t.code];
  const give = asOwner ? [t.code] : t.cards;
  const title = asOwner ? `Oferta ${t.alias} por tu ${t.code}` : `Tu oferta por el ${t.code}`;
  // Who made the proposal on the table right now.
  const lead = asOwner
    ? t.lastBy === "offerer"
      ? "Te ofrecen"
      : "Le has pedido"
    : t.lastBy === "owner"
      ? "Te piden"
      : "Ofreces";
  const missing = albumCodes ? new Set(receive.filter((c) => !albumCodes.includes(c))).size : null;
  const albumNote =
    missing === null ? null : missing === 0 ? "Ya las tienes" : missing === 1 ? "1 te falta" : `${missing} te faltan`;
  return (
    <li>
      <Link
        href={paths.card(slug, t.listingId)}
        aria-label={`${title}. ${lead} ${joinCodes(asOwner ? receive : give)}${albumNote ? `. ${albumNote}` : ""}`}
        className={cn(
          "flex h-full flex-col gap-2.5 rounded-[14px] px-3.5 py-3 text-ink transition-transform active:scale-[0.98]",
          t.myTurn ? "border-2 border-turn bg-panel" : "border border-line bg-parchment",
        )}
      >
        <span className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 flex-col">
            <span className="text-[15px] leading-tight font-extrabold">{title}</span>
            <span className="text-xs text-muted-ink">{lead}</span>
          </span>
          {t.myTurn ? (
            <span className="shrink-0 rounded-full bg-turn px-2.5 py-1 text-xs font-extrabold text-white">
              Te toca
            </span>
          ) : (
            <ChevronRight aria-hidden="true" className="mt-0.5 size-[18px] shrink-0 text-muted-ink" strokeWidth={2.4} />
          )}
        </span>
        <span aria-hidden="true" className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <TradeSide label="Recibes" codes={receive} albumCodes={albumCodes} />
          <SwapIcon className="mt-4 size-5 text-muted-ink" />
          <TradeSide label="Das" codes={give} />
        </span>
        <span className="flex items-center justify-between gap-2">
          <ExpiryTag expiresAt={t.expiresAt} />
          {albumNote && (
            <span
              className={cn(
                "text-xs font-bold",
                missing ? "text-ok" : "text-muted-ink",
              )}
            >
              {albumNote}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

function TradeSide({
  label,
  codes,
  albumCodes = null,
}: {
  label: string;
  codes: string[];
  /** Marks the cards against your album (only for what you receive). */
  albumCodes?: string[] | null;
}) {
  return (
    <span className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[11px] font-bold text-muted-ink">{label}</span>
      <span className="flex flex-wrap gap-1.5 pt-1.5">
        {codes.map((c, i) => (
          <MiniCard key={`${c}-${i}`} code={c} inAlbum={albumStatus(albumCodes, c)} />
        ))}
      </span>
    </span>
  );
}
