import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { albumStatus, joinCodes } from "@/components/card-utils";
import { MiniCard } from "@/components/cards";
import { ExpiryTag } from "@/components/expiry-tag";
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
      <div className="flex flex-col gap-3.5 lg:grid lg:grid-cols-3 lg:items-start lg:gap-6">
        <Group title={`Te toca responder (${myTurn.length})`} highlight>
          {myTurn.map((t) => (
            <Row key={t.negotiationId} slug={slug} item={t} albumCodes={albumCodes} />
          ))}
        </Group>
        <Group title={`Esperando respuesta (${waiting.length})`}>
          {waiting.map((t) => (
            <Row key={t.negotiationId} slug={slug} item={t} albumCodes={albumCodes} />
          ))}
        </Group>
        <Group title={`Tus cartas sin ofertas (${idleListings.length})`}>
          {idleListings.map((l) => (
            <RowLink
              key={l.listingId}
              href={paths.card(slug, l.listingId)}
              code={l.code}
              title={`Tu carta ${l.code}`}
              detail={`En la mesa desde ${sinceLabel(l.createdAt)}`}
            />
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
          <ul className="grid gap-1.5 lg:grid-cols-2 lg:gap-2.5">
            {[...toHandOver, ...handedOver, ...cancelled].map((t) => (
              <ClosedRow key={t.id} slug={slug} trade={t} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ClosedRow({ slug, trade: t }: { slug: string; trade: TradeView }) {
  const sides = tradeSides(t);
  const { give: gave, receive: got } = sides;
  return (
    <li
      className={cn(
        "flex flex-col gap-2.5 rounded-xl border px-3 py-2.5 text-ink lg:px-3.5 lg:py-3",
        sides.status === "cancelled"
          ? "border-dashed border-field bg-panel-2/70"
          : sides.status === "exchanged"
            ? "border-line bg-panel-2"
            : "border-line bg-parchment",
      )}
    >
      <Link
        href={paths.trade(slug, t.id)}
        className={cn("flex items-center gap-3", sides.status === "cancelled" && "opacity-60")}
      >
        <MiniCard code={got[0]} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-extrabold">Con {sides.otherName}</span>
          <span className="truncate text-[13px] text-muted-ink">
            {sides.status === "cancelled"
              ? `Ibas a dar ${joinCodes(gave)} por ${joinCodes(got)}`
              : `Das ${joinCodes(gave)}, recibes ${joinCodes(got)}${sides.status === "pending" ? " (en camino)" : ""}`}
          </span>
        </span>
        <ChevronRight className="size-[18px] shrink-0 text-muted-ink" strokeWidth={2.4} />
      </Link>
      <ExchangeToggle
        {...sides}
        setExchanged={setTradeExchangedAction.bind(null, t.id)}
        cancel={cancelTradeAction.bind(null, t.id)}
      />
    </li>
  );
}

function Group({
  title,
  highlight = false,
  children,
}: {
  title: string;
  highlight?: boolean;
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
      {children.length > 0 ? (
        <ul className="flex flex-col gap-1.5 lg:gap-2">{children}</ul>
      ) : (
        <p className="px-0.5 text-[13px] text-muted-table/80">Nada por aquí.</p>
      )}
    </section>
  );
}

function Row({
  slug,
  item: t,
  albumCodes,
}: {
  slug: string;
  item: MyTradeItem;
  albumCodes: string[] | null;
}) {
  const cards = joinCodes(t.cards);
  const title =
    t.role === "owner" ? `Oferta ${t.alias} por tu ${t.code}` : `Tu oferta por un ${t.code}`;
  let detail =
    t.role === "owner"
      ? t.lastBy === "offerer"
        ? `Te da ${cards}`
        : `Le pediste ${cards}`
      : t.lastBy === "owner"
        ? `Te piden ${cards}`
        : `Ofreces ${cards}`;
  // As the owner you receive the proposal's cards: say how many are new.
  if (t.role === "owner" && albumCodes) {
    const missing = new Set(t.cards.filter((c) => !albumCodes.includes(c))).size;
    detail += missing === 0 ? ". Ya las tienes" : `. ${missing === 1 ? "1 te falta" : `${missing} te faltan`}`;
  }
  return (
    <RowLink
      href={paths.card(slug, t.listingId)}
      code={t.code}
      title={title}
      detail={detail}
      expiresAt={t.expiresAt}
      turn={t.myTurn}
      // As the offerer you would receive the listed card.
      inAlbum={t.role === "offerer" ? albumStatus(albumCodes, t.code) : null}
    />
  );
}

function RowLink({
  href,
  code,
  title,
  detail,
  turn = false,
  inAlbum = null,
  expiresAt,
}: {
  href: string;
  code: string;
  title: string;
  detail: string;
  turn?: boolean;
  inAlbum?: boolean | null;
  /** Open offers: when they expire without an answer. */
  expiresAt?: Date;
}) {
  return (
    <li>
      <Link
        href={href}
        className={cn(
          "flex items-center gap-3 rounded-xl px-3 py-2.5 text-ink lg:px-3.5 lg:py-3",
          turn ? "border-2 border-turn bg-panel" : "border border-line bg-parchment",
        )}
      >
        <MiniCard code={code} inAlbum={inAlbum} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[15px] font-extrabold">{title}</span>
          <span className="truncate text-[13px] text-muted-ink">{detail}</span>
          {expiresAt && <ExpiryTag expiresAt={expiresAt} className="mt-0.5" />}
        </span>
        <ChevronRight className="size-[18px] shrink-0 text-muted-ink" strokeWidth={2.4} />
      </Link>
    </li>
  );
}
