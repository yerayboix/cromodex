"use client";

import { cn } from "cn";
import { Check, Plus, Puzzle } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import {
  type BoardFilter,
  parseBoardFilter,
  rememberBoardFilter,
  useRememberedBoardFilter,
} from "@/components/board-filter";
import {
  bodyClass,
  faceLook,
  frameClass,
  frameDelay,
  ghostClass,
  kindWords,
  lookPillClass,
} from "@/components/card-utils";
import { TradeWindowNotice } from "@/components/trade-window-notice";
import { btnGold } from "@/components/ui-classes";
import { cardInfo, shinyLabel } from "@/lib/collections";
import { paths } from "@/lib/paths";
import type { BoardCard } from "@/server/queries";

/**
 * The cards on the table. Reads the filter (?filter=missing) and the open
 * card (/cards/:id) from the URL so the board stays mounted while you move
 * between the board and a card.
 */
export function BoardGrid({
  slug,
  cards: all,
  wantedCodes,
  albumCodes,
}: {
  slug: string;
  cards: BoardCard[];
  wantedCodes: string[];
  /** Codes in your private album. */
  albumCodes: string[];
}) {
  // Album marks only once you have started your album; before that every
  // card would say "Te falta".
  const album = albumCodes.length > 0 ? new Set(albumCodes) : null;
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const onBoard = pathname === paths.board(slug);
  // On the board the URL decides; with a card open, the last board filter
  // stays (so "Me faltan" survives opening cards and making offers).
  const urlFilter = parseBoardFilter(searchParams.get("filter"));
  const remembered = useRememberedBoardFilter(slug);
  const filter: BoardFilter | null = onBoard ? urlFilter : remembered;
  useEffect(() => {
    if (onBoard) rememberBoardFilter(slug, urlFilter);
  }, [onBoard, slug, urlFilter]);
  const missing = filter === "missing";
  const selectedId = /\/cards\/([^/]+)/.exec(pathname)?.[1];
  // When a panel or dialog is open it carries the page heading.
  const Heading = onBoard ? "h1" : "h2";
  const hasChrome = all.some((c) => cardInfo(slug, c.code).chrome);
  const hasSets = all.some((c) => cardInfo(slug, c.code).piece);

  // "Me faltan": cards someone else offers that are missing from your album;
  // until you start an album, the codes on your wanted list instead.
  const wanted = new Set(wantedCodes);
  const isMissing = (code: string) => (album ? !album.has(code) : wanted.has(code));
  const cards = all.filter((c) => {
    if (filter === "missing") return !c.isMine && isMissing(c.code);
    if (filter === "chrome") return cardInfo(slug, c.code).chrome;
    if (filter === "sets") return cardInfo(slug, c.code).piece !== null;
    return true;
  });

  if (all.length === 0) return <EmptyBoard slug={slug} Heading={Heading} />;

  return (
    <div className="flex flex-col gap-3 lg:gap-6">
      <TradeWindowNotice className="-mb-0.5 lg:-mb-2" />
      <div className="flex flex-wrap items-center justify-between gap-2 lg:items-end lg:gap-4">
        <div className="flex items-baseline gap-3.5">
          <Heading className="sr-only font-display text-[34px] leading-none lg:not-sr-only">
            Mesa
          </Heading>
          <span className="hidden text-[15px] text-muted-table lg:inline">
            {countLabel(all.length)}, ninguna con el nombre de su dueño
          </span>
        </div>
        <div className="flex w-full items-center justify-between gap-2 lg:w-auto">
          <nav
            aria-label="Filtrar la mesa"
            className="-ml-4 flex min-w-0 flex-1 gap-1.5 overflow-x-auto pl-4 [scrollbar-width:none] lg:ml-0 lg:flex-none lg:pl-0"
          >
            <FilterLink href={paths.board(slug)} active={filter === null}>
              Todas
            </FilterLink>
            <FilterLink href={paths.missing(slug)} active={missing}>
              Me faltan
            </FilterLink>
            {(hasChrome || filter === "chrome") && (
              <FilterLink href={paths.boardFilter(slug, "chrome")} active={filter === "chrome"}>
                {shinyLabel(slug)}
              </FilterLink>
            )}
            {(hasSets || filter === "sets") && (
              <FilterLink href={paths.boardFilter(slug, "sets")} active={filter === "sets"}>
                Conjuntos
              </FilterLink>
            )}
          </nav>
          <span className="shrink-0 text-[13px] text-muted-table lg:hidden">
            {countLabel(cards.length)}
          </span>
        </div>
      </div>

      {cards.length === 0 ? (
        <div className="flex flex-col items-start gap-3 py-10">
          <p className="max-w-md text-[15px] leading-normal text-muted-table">
            {filter === "chrome"
              ? `Ahora mismo no hay ${shinyLabel(slug) === "Cromadas" ? "ninguna cromada" : "ninguna carta especial"} en la mesa.`
              : filter === "sets"
                ? "Ahora mismo no hay ninguna pieza de un conjunto en la mesa."
                : album
                  ? "Ahora mismo no hay en la mesa ninguna carta que te falte en el álbum."
                  : "Ahora mismo no hay ninguna carta de tu lista en la mesa."}
          </p>
          {filter === "missing" && (
            <Link
              href={album ? paths.album(slug) : paths.wanted(slug)}
              className="font-bold text-parchment underline underline-offset-4"
            >
              {album ? "Ver tu álbum" : "Revisar tus buscadas"}
            </Link>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-3 gap-x-2.5 gap-y-3 lg:grid-cols-[repeat(auto-fill,minmax(140px,1fr))] lg:gap-x-[18px] lg:gap-y-[22px]">
          {cards.map((card, i) => (
            <li
              key={card.id}
              className="motion-safe:animate-[fade-up_180ms_ease-out_backwards]"
              // A short cascade as the table loads (capped, so long tables do not wait).
              style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}
            >
              <CardTile
                slug={slug}
                card={card}
                selected={card.id === selectedId}
                inAlbum={album && !card.isMine ? album.has(card.code) : null}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function countLabel(n: number) {
  return n === 1 ? "1 carta" : `${n} cartas`;
}

function FilterLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-[38px] shrink-0 items-center rounded-lg px-3.5 whitespace-nowrap text-sm lg:h-10 lg:px-4 lg:text-[15px]",
        active
          ? "bg-parchment font-bold text-ink"
          : "border-[1.5px] border-outline font-semibold text-parchment hover:bg-parchment/5",
      )}
    >
      {children}
    </Link>
  );
}

function offersLabel(card: BoardCard) {
  if (card.hasMyOffer) return "Tu oferta";
  if (card.offerCount === 0) return "Sin ofertas";
  return card.offerCount === 1 ? "1 oferta" : `${card.offerCount} ofertas`;
}

function CardTile({
  slug,
  card,
  selected,
  inAlbum,
}: {
  slug: string;
  card: BoardCard;
  selected: boolean;
  /** In your album (true), missing from it (false), or not shown (null). */
  inAlbum: boolean | null;
}) {
  const label = offersLabel(card);
  const info = cardInfo(slug, card.code);
  const picture = faceLook(info, "bg-card-blank", "bg-panel-2");
  const kind = [
    info.kind ? info.kind.short : info.chrome ? "Cromada" : null,
    info.piece ? `${info.piece.index}/${info.piece.size}` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const aria = [
    `Carta ${card.code}`,
    ...kindWords(info),
    label,
    card.isMine ? "tuya" : null,
    inAlbum === true ? "ya la tienes" : inAlbum === false ? "te falta" : null,
    card.myTurn ? "te toca responder" : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Link
      href={paths.card(slug, card.id)}
      aria-label={aria}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "relative block rounded-[10px] text-ink shadow-card transition-[transform,box-shadow] duration-150 ease-out hover:-translate-y-0.5 active:translate-y-px active:scale-[0.97] active:shadow-[0_1px_0_rgb(4_22_33/0.6)] motion-reduce:transition-none",
        selected && "-translate-y-1 outline-3 outline-offset-4 outline-gold",
      )}
    >
      <div className={cn("rounded-[10px] p-[3px]", frameClass(info))} style={frameDelay(card.id)}>
        <div
          className={cn(
            "flex h-[162px] flex-col gap-[5px] rounded-[7px] p-[5px] lg:h-[200px] lg:gap-1.5 lg:p-1.5",
            bodyClass(info),
          )}
        >
          <div
            className={cn(
              "relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[5px]",
              picture.className,
            )}
            style={{ ...picture.style, ...frameDelay(card.id) }}
          >
            <span aria-hidden="true" className={cn("font-display text-[34px] lg:text-[40px]", ghostClass(info))}>
              {card.code}
            </span>
            {inAlbum !== null && (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute bottom-1 left-1 flex h-5 items-center gap-0.5 rounded-full px-1.5 text-[11px] font-extrabold lg:h-[22px] lg:px-2 lg:text-xs",
                  inAlbum ? "bg-ink text-parchment" : "bg-ok text-white",
                )}
              >
                {inAlbum && <Check className="size-3" strokeWidth={3.2} />}
                {inAlbum ? "La tienes" : "Te falta"}
              </span>
            )}
          </div>
          <div className="flex items-baseline justify-between gap-1 px-0.5">
            <span className="font-display text-[17px] leading-none lg:text-[19px]">
              {card.code}
            </span>
            <span
              className={cn(
                "truncate text-xs font-semibold",
                info.look === "gold" ? "text-[#8a5a10]" : "text-muted-ink",
              )}
            >
              {label}
            </span>
          </div>
        </div>
      </div>
      {kind && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute -top-1.5 -left-1 flex h-[22px] items-center gap-1 rounded-full px-2 text-[11px] font-extrabold shadow-[0_2px_0_rgb(4_22_33/0.55)] lg:-top-[7px] lg:-left-[5px] lg:h-6 lg:px-[9px] lg:text-xs",
            info.piece ? "bg-parchment text-ok" : lookPillClass(info),
          )}
        >
          {info.piece && <Puzzle className="size-3" strokeWidth={2.6} />}
          {kind}
        </span>
      )}
      {card.myTurn ? (
        <Badge className="bg-turn text-white">Te toca</Badge>
      ) : card.isMine ? (
        <Badge className="bg-gold text-ink">Tuya</Badge>
      ) : null}
    </Link>
  );
}

function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute -top-1.5 -right-1 flex h-[22px] items-center rounded-full px-2 text-xs font-extrabold shadow-[0_2px_0_rgb(4_22_33/0.55)] lg:-top-[7px] lg:-right-[5px] lg:h-6 lg:px-[9px]",
        className,
      )}
    >
      {children}
    </span>
  );
}

function EmptyBoard({ slug, Heading }: { slug: string; Heading: "h1" | "h2" }) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <TradeWindowNotice />
      <div className="hidden items-baseline gap-3.5 lg:flex">
        <Heading className="font-display text-[34px] leading-none">Mesa</Heading>
        <span className="text-[15px] text-muted-table">0 cartas</span>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-5 py-16 text-center">
        <div aria-hidden="true" className="flex gap-4.5">
          <div className="flex h-[150px] w-[110px] items-center justify-center rounded-xl border-[2.5px] border-dashed border-outline text-muted-table lg:h-[180px] lg:w-[130px]">
            <Plus className="size-9" strokeWidth={2.4} />
          </div>
          <div className="hidden h-[180px] w-[130px] rounded-xl border-2 border-dashed border-outline/45 lg:block" />
          <div className="hidden h-[180px] w-[130px] rounded-xl border-2 border-dashed border-outline/25 lg:block" />
        </div>
        <div className="flex max-w-[460px] flex-col gap-2.5">
          <h2 className="font-display text-2xl leading-tight lg:text-[28px]">
            La mesa está vacía
          </h2>
          <p className="text-[15px] leading-normal text-muted-table lg:text-base">
            Publica tus repetidas para que el resto pueda hacerte ofertas. Nadie verá
            que son tuyas.
          </p>
        </div>
        <Link href={paths.publish(slug)} className={btnGold}>
          <Plus className="size-5" strokeWidth={2.6} />
          Publicar carta
        </Link>
      </div>
    </div>
  );
}
