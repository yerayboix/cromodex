"use client";

import { cn } from "cn";
import { Clock, Lock, Minus, Plus, Puzzle, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createContext, use, useOptimistic, useState, useTransition } from "react";

import {
  emptySlotClass,
  emptySlotText,
  faceLook,
  frameClass,
  frameDelay,
  joinCodes,
  kindWords,
} from "@/components/card-utils";
import { BigCard } from "@/components/cards";
import { CodeField, Keypad, useCodeInput, useKeypad } from "@/components/code-entry";
import { Modal, SheetHandle } from "@/components/modal";
import { btnGold, btnOutline, btnPrimary } from "@/components/ui-classes";
import {
  type CardSet,
  albumSections,
  cardInfo,
  collectionSets,
  setName,
  shinyLabel,
} from "@/lib/collections";
import { type CardStock, NO_STOCK, freeRepeats } from "@/lib/card-stock";
import { paths } from "@/lib/paths";

import type { ActionState } from "../actions";

type Copies = Record<string, number>;
type Filter = "all" | "missing" | "repeats" | "incoming" | "committed";

/** Your cards in trades not handed over yet, and on the table. */
type Pending = Pick<CardStock, "committed" | "incoming" | "listed">;
const PendingContext = createContext<Record<string, Pending>>({});

function usePending(code: string): Pending {
  return use(PendingContext)[code] ?? NO_STOCK;
}

/** Cards saved at once (mirrors MAX_PACK on the server). */
const MAX_PACK = 10;
const PACK_SIZE = 5;
const MAX_COPIES = 99;

/**
 * The album: every card of the collection, empty slots for the ones you are
 * missing. Changes show at once (optimistic) and are saved in the background.
 */
export function Album({
  slug,
  codes,
  copies: saved,
  stock,
  addPack,
  setCopies,
}: {
  slug: string;
  codes: string[];
  copies: Copies;
  stock: Record<string, Pending>;
  addPack: (codes: string[]) => Promise<ActionState>;
  setCopies: (code: string, copies: number) => Promise<ActionState>;
}) {
  const [copies, apply] = useOptimistic(saved, (state: Copies, change: Copies) => {
    const next = { ...state };
    for (const [code, n] of Object.entries(change)) {
      if (n > 0) next[code] = n;
      else delete next[code];
    }
    return next;
  });
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [packOpen, setPackOpen] = useState(false);

  const filterParam = useSearchParams().get("filter");
  const filter: Filter =
    filterParam === "missing" ||
    filterParam === "repeats" ||
    filterParam === "incoming" ||
    filterParam === "committed"
      ? filterParam
      : "all";

  const owned = codes.filter((c) => copies[c]).length;
  const missing = codes.length - owned;
  const repeats = codes.reduce((sum, c) => sum + Math.max(0, (copies[c] ?? 0) - 1), 0);
  const pct = codes.length ? (owned / codes.length) * 100 : 0;
  const incoming = codes.filter((c) => (stock[c]?.incoming ?? 0) > 0).length;
  const committed = codes.filter((c) => (stock[c]?.committed ?? 0) > 0).length;

  const visible = codes.filter((c) => {
    if (filter === "missing") return !copies[c];
    if (filter === "repeats") return (copies[c] ?? 0) > 1;
    if (filter === "incoming") return (stock[c]?.incoming ?? 0) > 0;
    if (filter === "committed") return (stock[c]?.committed ?? 0) > 0;
    return true;
  });
  const sections = albumSections(slug, visible);

  const chromeCodes = codes.filter((c) => cardInfo(slug, c).chrome);
  const chromeOwned = chromeCodes.filter((c) => copies[c]).length;
  const sets = collectionSets(slug);
  const setsDone = sets.filter((s) => s.codes.every((c) => copies[c])).length;

  const change = (code: string, n: number) => {
    setError(null);
    startTransition(async () => {
      apply({ [code]: n });
      const result = await setCopies(code, n);
      if (result.error) setError(result.error);
    });
  };

  // Called inside the pack form's transition, so the optimistic update holds
  // until the server answers.
  const savePack = async (pack: string[]) => {
    const next: Copies = {};
    for (const code of pack) next[code] = Math.min((next[code] ?? copies[code] ?? 0) + 1, MAX_COPIES);
    apply(next);
    return addPack(pack);
  };

  return (
    <PendingContext value={stock}>
    <div className="relative flex flex-col gap-5 px-4 pt-4.5 lg:flex-row lg:items-start lg:gap-8 lg:px-9 lg:pt-7.5">
      <div className="flex min-w-0 flex-1 flex-col gap-4 lg:gap-5 motion-safe:animate-[fade-up_180ms_ease-out_backwards]">
        <header className="flex flex-col gap-3 px-0.5 lg:gap-3.5 lg:px-0">
          <div className="flex items-end justify-between gap-3">
            <div className="flex flex-col gap-1 lg:gap-1.5">
              <h1 className="font-display text-[28px] leading-none lg:text-[34px]">Mi álbum</h1>
              <p className="text-[13px] leading-snug text-muted-table lg:text-[15px]">
                <Lock
                  aria-hidden="true"
                  className="mr-1.5 inline size-3.5 align-[-2px]"
                  strokeWidth={2.4}
                />
                Solo lo ves tú
                <span className="hidden lg:inline">. Haz clic en una carta para cambiar cuántas tienes.</span>
              </p>
            </div>
            <p className="shrink-0 leading-none whitespace-nowrap">
              <span className="font-display text-[30px] text-gold lg:text-[38px]">{owned}</span>
              <span className="text-[15px] font-bold text-muted-table lg:text-[17px]">
                {" "}/ {codes.length}
                <span className="hidden lg:inline"> pegadas</span>
              </span>
            </p>
          </div>
          <div
            role="progressbar"
            aria-label="Cartas pegadas"
            aria-valuemin={0}
            aria-valuemax={codes.length}
            aria-valuenow={owned}
            className="h-2 overflow-hidden rounded-full bg-parchment/14 lg:h-2.5"
          >
            <div
              className="h-full rounded-full bg-gold transition-[width] duration-500 ease-out motion-reduce:transition-none"
              style={{ width: `${pct}%` }}
            />
          </div>
          {(chromeCodes.length > 0 || sets.length > 0) && (
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-table lg:text-sm">
              {chromeCodes.length > 0 && (
                <span className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={cn("size-3 rounded-[3px]", frameClass(cardInfo(slug, chromeCodes[0])))}
                  />
                  {shinyLabel(slug)} {chromeOwned} de {chromeCodes.length}
                </span>
              )}
              {sets.length > 0 && (
                <span className="flex items-center gap-1.5">
                  <Puzzle aria-hidden="true" className="size-3.5 text-gold" strokeWidth={2.4} />
                  Conjuntos completos {setsDone} de {sets.length}
                </span>
              )}
            </p>
          )}
          <nav aria-label="Filtrar el álbum" className="flex flex-wrap gap-2">
            <FilterLink href={paths.album(slug)} active={filter === "all"}>
              Todas
            </FilterLink>
            <FilterLink href={paths.albumFilter(slug, "missing")} active={filter === "missing"}>
              Me faltan {missing}
            </FilterLink>
            <FilterLink href={paths.albumFilter(slug, "repeats")} active={filter === "repeats"}>
              Repetidas {repeats}
            </FilterLink>
            {(incoming > 0 || filter === "incoming") && (
              <FilterLink href={paths.albumFilter(slug, "incoming")} active={filter === "incoming"}>
                <Clock aria-hidden="true" className="mr-1.5 size-3.5" strokeWidth={2.6} />
                En camino {incoming}
              </FilterLink>
            )}
            {(committed > 0 || filter === "committed") && (
              <FilterLink href={paths.albumFilter(slug, "committed")} active={filter === "committed"}>
                <Lock aria-hidden="true" className="mr-1.5 size-3.5" strokeWidth={2.6} />
                Comprometidas {committed}
              </FilterLink>
            )}
          </nav>
        </header>

        {error && (
          <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-semibold text-danger-ink">
            {error}
          </p>
        )}

        {owned === 0 && filter === "all" && (
          <p className="max-w-xl px-0.5 text-[15px] leading-normal text-muted-table">
            Tu álbum está vacío. Registra las cartas de un sobre, o pulsa cualquier hueco para
            marcar una carta que ya tengas.
          </p>
        )}

        {visible.length === 0 ? (
          <p className="px-0.5 py-8 text-[15px] text-muted-table">
            {filter === "missing"
              ? "No te falta ninguna. ¡Álbum completo!"
              : filter === "incoming"
                ? "No tienes cartas en camino."
                : filter === "committed"
                  ? "No tienes cartas comprometidas en tratos."
                  : "Todavía no tienes repetidas."}
          </p>
        ) : (
          <>
            {sections.map((s, i) =>
              // The plain cards first, without a heading; then each group.
              i === 0 && s.title === "Cartas" ? (
                <SlotGrid key={s.title} slug={slug} label={s.title} codes={s.codes} copies={copies} onOpen={setOpenCode} />
              ) : (
                <section key={s.title} aria-labelledby={`album-section-${i}`} className="flex flex-col gap-2.5">
                  <h2 id={`album-section-${i}`} className="px-0.5 font-display text-lg lg:text-[21px]">
                    {s.title}
                  </h2>
                  <SlotGrid slug={slug} label={s.title} codes={s.codes} copies={copies} onOpen={setOpenCode} />
                </section>
              ),
            )}
          </>
        )}
      </div>

      {/* Desktop: the pack form sits beside the album. */}
      <section
        aria-labelledby="pack-desktop-title"
        className="sticky top-7.5 hidden w-[320px] shrink-0 flex-col gap-4 rounded-[18px] bg-parchment px-5 pt-5 pb-5.5 text-ink lg:flex"
      >
        <PackForm
          id="pack-desktop"
          slug={slug}
          copies={copies}
          save={savePack}
          intro="Escribe cada código y pulsa Intro."
        />
      </section>

      {/* Phones: a floating button opens the pack form as a sheet. */}
      <button
        type="button"
        onClick={() => setPackOpen(true)}
        className={cn(btnGold, "fixed right-4 bottom-[92px] z-10 rounded-full pr-5 pl-4 lg:hidden")}
      >
        <Plus aria-hidden="true" className="size-5" strokeWidth={2.6} />
        Registrar sobre
      </button>
      <Modal open={packOpen} onClose={() => setPackOpen(false)} labelledBy="pack-mobile-title" className="lg:hidden">
        <div className="flex flex-col gap-4 px-4.5 pt-2.5 pb-6">
          <SheetHandle />
          <PackForm
            id="pack-mobile"
            slug={slug}
            copies={copies}
            save={savePack}
            intro="Escribe los códigos de las cartas que te han salido."
            onClose={() => setPackOpen(false)}
          />
        </div>
      </Modal>

      <Modal open={openCode !== null} onClose={() => setOpenCode(null)} labelledBy="album-card-title">
        {openCode && (
          <CardSheet
            slug={slug}
            code={openCode}
            count={copies[openCode] ?? 0}
            copies={copies}
            onChange={(n) => change(openCode, n)}
            onClose={() => setOpenCode(null)}
          />
        )}
      </Modal>
    </div>
    </PendingContext>
  );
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
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 items-center rounded-full px-3.5 text-sm lg:h-[38px] lg:px-4",
        active
          ? "bg-parchment font-extrabold text-ink"
          : "border-[1.5px] border-parchment/30 font-bold text-parchment hover:bg-parchment/5",
      )}
    >
      {children}
    </Link>
  );
}

function SlotGrid({
  slug,
  label,
  codes,
  copies,
  onOpen,
}: {
  slug: string;
  label: string;
  codes: string[];
  copies: Copies;
  onOpen: (code: string) => void;
}) {
  // A set is drawn once, as a block, where its first visible piece would be.
  const drawn = new Set<CardSet>();
  return (
    <ul
      aria-label={label}
      className="grid grid-cols-6 gap-x-[7px] gap-y-2 sm:grid-cols-[repeat(auto-fill,minmax(56px,1fr))] lg:gap-x-2 lg:gap-y-2.5"
    >
      {codes.map((code) => {
        const piece = cardInfo(slug, code).piece;
        if (piece) {
          if (drawn.has(piece.set)) return null;
          drawn.add(piece.set);
          return (
            <li key={code} className="col-span-full">
              <SetBlock slug={slug} set={piece.set} copies={copies} onOpen={onOpen} />
            </li>
          );
        }
        return (
          <li key={code}>
            <Slot slug={slug} code={code} count={copies[code] ?? 0} onOpen={() => onOpen(code)} />
          </li>
        );
      })}
    </ul>
  );
}

/** "Te falta la 3", "Te faltan la 2 y la 3", "Completo" (UI copy). */
function setMissingLabel(missing: string[]) {
  if (missing.length === 0) return "Completo. ¡Ya tienes la imagen entera!";
  const list = joinCodes(missing.map((c) => `la ${c}`));
  return missing.length === 1 ? `Te falta ${list}.` : `Te faltan ${list}.`;
}

/** A set as one block: its pieces in their real shape, and what is left. */
function SetBlock({
  slug,
  set,
  copies,
  onOpen,
}: {
  slug: string;
  set: CardSet;
  copies: Copies;
  onOpen: (code: string) => void;
}) {
  const have = set.codes.filter((c) => copies[c]).length;
  const missing = set.codes.filter((c) => !copies[c]);
  const titleId = `set-${set.codes[0]}`;
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "flex items-center gap-3.5 rounded-[14px] border-[1.5px] bg-table-deep/55 px-3 py-2.5 lg:gap-4",
        missing.length === 0 ? "border-ok/70" : "border-gold/40",
      )}
    >
      <div
        className="grid shrink-0 gap-0.5"
        style={{ gridTemplateColumns: `repeat(${set.cols}, 56px)` }}
      >
        {set.codes.map((code) => (
          <Slot
            key={code}
            slug={slug}
            code={code}
            count={copies[code] ?? 0}
            onOpen={() => onOpen(code)}
            inSet
          />
        ))}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 id={titleId} className="flex items-center gap-1.5 font-display text-[15px] leading-tight lg:text-base">
          <Puzzle aria-hidden="true" className="size-4 shrink-0 text-gold" strokeWidth={2.4} />
          {setName(set)}
        </h3>
        <p className="font-display text-xl leading-none text-gold">
          {have}{" "}
          <span className="font-body text-[13px] font-bold text-muted-table">
            de {set.codes.length} piezas
          </span>
        </p>
        <p className="text-[13px] leading-snug text-muted-table">{setMissingLabel(missing)}</p>
      </div>
    </section>
  );
}

function slotLabel(code: string, n: number, kind: string[] = []) {
  const name = [`El ${code}`, ...kind].join(", ");
  if (n === 0) return `${name}: te falta`;
  if (n === 1) return `${name}: la tienes`;
  return `${name}: la tienes, ${n - 1} ${n === 2 ? "repetida" : "repetidas"}`;
}

/** One place in the album: an empty slot, or the card when you own it. */
function Slot({
  slug,
  code,
  count,
  onOpen,
  inSet = false,
}: {
  slug: string;
  code: string;
  count: number;
  onOpen: () => void;
  /** Drawn inside its set's block: the gold outline marks the gap. */
  inSet?: boolean;
}) {
  const owned = count > 0;
  const info = cardInfo(slug, code);
  const face = faceLook(info, "bg-parchment");
  const kind = kindWords(info).filter((w) => !w.startsWith("pieza"));
  const pending = usePending(code);
  const onTheWay = !owned && pending.incoming > 0;
  const committed = owned && pending.committed > 0;
  const status = [
    onTheWay ? "en camino" : null,
    committed ? `${pending.committed} comprometida${pending.committed > 1 ? "s" : ""}` : null,
  ].filter(Boolean);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={[slotLabel(code, count, kind), ...status].join(", ")}
      aria-haspopup="dialog"
      className={cn(
        "relative block w-full rounded-md p-0.5 transition-transform active:scale-95 motion-reduce:transition-none",
        owned
          ? frameClass(info, "bg-wood")
          : cn(
              "outline-[1.5px] -outline-offset-[1.5px] outline-dashed",
              onTheWay
                ? "outline-[#8fd3b8] hover:outline-[#cfefe2]"
                : inSet
                  ? "outline-gold/55 hover:outline-gold"
                  : emptySlotClass(info),
            ),
      )}
      style={frameDelay(code)}
    >
      <span
        className={cn(
          "flex h-[66px] items-end justify-center rounded pb-1.5 font-display text-base leading-none lg:h-[72px] lg:text-[17px]",
          owned
            ? cn("text-ink", face.className, committed && "shadow-[inset_0_-6px_0_#e9c46a]")
            : onTheWay
              ? "bg-ok/20 text-[#cfefe2]"
              : cn("bg-table-deep/55", inSet ? "text-[#e9c46a]" : emptySlotText(info)),
        )}
        style={owned ? face.style : undefined}
      >
        {code}
      </span>
      {(onTheWay || committed) && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute -bottom-2 left-1/2 flex h-[17px] -translate-x-1/2 items-center gap-0.5 rounded-full border-2 border-table px-1.5 text-[9px] font-extrabold whitespace-nowrap lg:text-[10px]",
            onTheWay ? "bg-ok text-white" : "bg-[#f7de8a] text-[#6b3d06]",
          )}
        >
          {onTheWay ? "En camino" : pending.committed > 1 ? `${pending.committed} compr.` : "Comprom."}
        </span>
      )}
      {count > 1 && (
        <span
          aria-hidden="true"
          className="absolute -top-1.5 -right-1.5 flex h-5 min-w-[22px] items-center justify-center rounded-full border-2 border-table bg-ok px-1 text-[11px] font-extrabold text-white"
        >
          +{count - 1}
        </span>
      )}
    </button>
  );
}

/** Sheet of one card: how many copies you have, and publishing a repeat. */
function CardSheet({
  slug,
  code,
  count,
  onChange,
  onClose,
  copies,
}: {
  slug: string;
  code: string;
  count: number;
  onChange: (n: number) => void;
  onClose: () => void;
  copies: Copies;
}) {
  const pending = usePending(code);
  // Repeats you can still trade: not committed in a trade nor on the table.
  const repeats = freeRepeats(count, pending);
  const info = cardInfo(slug, code);
  const setHave = info.piece ? info.piece.set.codes.filter((c) => copies[c]).length : 0;
  return (
    <div className="flex flex-col gap-5 px-4.5 pt-2.5 pb-6.5 lg:p-7">
      <SheetHandle />
      <div className="flex items-center gap-4.5">
        <BigCard code={code} size="sm" className={cn(count === 0 && "opacity-45 grayscale")} />
        <div className="flex flex-col gap-1.5">
          <h2 id="album-card-title" className="font-display text-2xl leading-tight">
            El {code}
          </h2>
          {count === 0 ? (
            <p className="text-[15px] font-bold text-muted-ink">
              {pending.incoming > 0 ? "En camino" : "Te falta"}
            </p>
          ) : (
            <>
              <p className="text-[15px] font-bold text-ok">Pegada en tu álbum</p>
              <p className="text-sm text-muted-ink">
                {count === 1 ? "Tienes 1 copia." : `Tienes ${count} copias.`}{" "}
                {repeats > 0 && `${repeats} ${repeats === 1 ? "repetida libre" : "repetidas libres"}.`}
              </p>
            </>
          )}
          {info.chrome && (
            <p
              className={cn(
                "text-sm font-bold",
                info.look === "gold" ? "text-[#8a5a10]" : "text-[#4d5a64]",
              )}
            >
              {info.kind ? info.kind.name : "Cromada"}
            </p>
          )}
          {info.piece && (
            <p className="flex items-start gap-1.5 text-sm leading-snug text-muted-ink">
              <Puzzle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-ok" strokeWidth={2.6} />
              <span>
                Pieza {info.piece.index} de {info.piece.size} del {setName(info.piece.set).toLowerCase()}.
                Tienes {setHave} de {info.piece.size}.
              </span>
            </p>
          )}
        </div>
      </div>

      {pending.committed > 0 && count > 0 && (
        <p className="flex items-start gap-2.5 rounded-xl border border-[#e9c46a] bg-[#fbefc9] px-3.5 py-3 text-sm leading-snug">
          <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[#8a5a10]" strokeWidth={2.4} />
          <span>
            {pending.committed === 1 ? "1 está comprometida" : `${pending.committed} están comprometidas`} en
            tratos aceptados. Cuando marquéis las cartas como entregadas, te
            {count - pending.committed === 1 ? " quedará 1" : ` quedarán ${Math.max(0, count - pending.committed)}`}.
          </span>
        </p>
      )}
      {pending.incoming > 0 && (
        <p className="flex items-start gap-2.5 rounded-xl border border-[#8fd3b8] bg-[#e3f1ea] px-3.5 py-3 text-sm leading-snug">
          <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ok" strokeWidth={2.4} />
          <span>
            {pending.incoming === 1 ? "Te va a llegar 1" : `Te van a llegar ${pending.incoming}`} en tratos
            aceptados. {pending.incoming === 1 ? "Entrará" : "Entrarán"} en tu álbum al marcarlas como entregadas.
          </span>
        </p>
      )}

      {count === 0 ? (
        <button type="button" onClick={() => onChange(1)} className={btnPrimary}>
          La tengo
        </button>
      ) : (
        <div className="flex flex-col gap-2">
          <span id="album-copies-label" className="text-[15px] font-bold">
            Copias que tienes
          </span>
          <div
            role="group"
            aria-labelledby="album-copies-label"
            className="flex h-[60px] items-center justify-between rounded-[14px] border-[1.5px] border-line bg-panel px-2"
          >
            <button
              type="button"
              aria-label="Quitar una copia"
              onClick={() => onChange(count - 1)}
              className="flex size-11 items-center justify-center rounded-full bg-panel-2 text-ink"
            >
              <Minus aria-hidden="true" className="size-[18px]" strokeWidth={3} />
            </button>
            <output aria-live="polite" className="font-display text-[28px]">
              {count}
            </output>
            <button
              type="button"
              aria-label="Añadir una copia"
              disabled={count >= MAX_COPIES}
              onClick={() => onChange(count + 1)}
              className="flex size-11 items-center justify-center rounded-full bg-table text-parchment disabled:opacity-50"
            >
              <Plus aria-hidden="true" className="size-[18px]" strokeWidth={3} />
            </button>
          </div>
          <p className="text-[13px] text-muted-ink">Baja a 0 si la registraste por error.</p>
        </div>
      )}

      {repeats > 0 ? (
        // Close the sheet on the way out: the router keeps this page's state
        // while it is hidden, so it would still be open on coming back.
        <Link href={paths.publish(slug, code)} onClick={onClose} className={btnGold}>
          Publicar una repetida en la mesa
        </Link>
      ) : (
        count > 1 && (
          <p className="text-[13px] text-muted-ink">
            No te quedan repetidas libres: las otras están comprometidas en tratos o ya en la mesa.
          </p>
        )
      )}
      <button type="button" onClick={onClose} className={btnOutline}>
        Cerrar
      </button>
    </div>
  );
}

/** Typing the cards of a pack and saving them all at once. */
function PackForm({
  id,
  slug,
  copies,
  save,
  intro,
  onClose,
}: {
  id: string;
  slug: string;
  copies: Copies;
  save: (codes: string[]) => Promise<ActionState>;
  intro: string;
  onClose?: () => void;
}) {
  const input = useCodeInput(slug);
  const keypad = useKeypad();
  const [pack, setPack] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const add = () => {
    if (pack.length >= MAX_PACK) {
      setError(`Guarda estas ${MAX_PACK} antes de seguir.`);
      return;
    }
    const code = input.take();
    if (code) {
      setError(null);
      setPack([...pack, code]);
    }
  };

  // A card is new if you did not have it and it is its first copy in this pack.
  const isNew = (code: string, i: number) => !copies[code] && pack.indexOf(code) === i;
  const fresh = pack.filter(isNew).length;
  const repeated = pack.length - fresh;
  // Fill the row up to a pack of 5; past that, one slot for the next card.
  const placeholders =
    pack.length >= MAX_PACK ? 0 : pack.length < PACK_SIZE ? PACK_SIZE - pack.length : 1;

  const submit = () => {
    setError(null);
    const codes = pack;
    startTransition(async () => {
      const result = await save(codes);
      if (result.error) {
        setError(result.error);
        return;
      }
      setPack([]);
      input.clear();
      onClose?.();
    });
  };

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={`${id}-title`} className="font-display text-2xl leading-none lg:text-[21px]">
            Registrar sobre
          </h2>
          <p className="text-sm text-muted-ink">{intro}</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-panel-2"
          >
            <X aria-hidden="true" className="size-[18px]" strokeWidth={2.8} />
          </button>
        )}
      </div>

      <ol aria-label="Cartas de este sobre" className="grid grid-cols-5 gap-2 lg:gap-1.5">
        {pack.map((code, i) => {
          const info = cardInfo(slug, code);
          const face = faceLook(info, "bg-panel");
          return (
          <li key={`${code}-${i}`} className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPack(pack.filter((_, j) => j !== i))}
              aria-label={`Quitar el ${code} del sobre`}
              className={cn("block w-full rounded-[7px] p-0.5 lg:rounded-md", frameClass(info, "bg-wood"))}
              style={frameDelay(code)}
            >
              <span
                className={cn(
                  "flex h-[78px] items-end justify-center rounded-[5px] pb-1.5 font-display text-lg leading-none text-ink lg:h-[62px] lg:rounded lg:text-[15px]",
                  face.className,
                )}
                style={face.style}
              >
                {code}
              </span>
            </button>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[11px] font-extrabold lg:text-[11px]",
                isNew(code, i) ? "bg-ok text-white" : "bg-panel-2 text-muted-ink",
              )}
            >
              {isNew(code, i) ? "Nueva" : "Repe"}
            </span>
          </li>
          );
        })}
        {Array.from({ length: placeholders }, (_, i) => (
          <li key={`empty-${i}`} aria-hidden="true" className="flex flex-col items-center gap-1.5">
            <span
              className={cn(
                "block h-[82px] w-full rounded-[7px] lg:h-[66px] lg:rounded-md",
                i === 0
                  ? "outline-2 -outline-offset-2 outline-table outline-solid"
                  : "outline-[1.5px] -outline-offset-[1.5px] outline-field outline-dashed",
              )}
            />
            <span className="invisible text-[11px]">-</span>
          </li>
        ))}
      </ol>

      <CodeField
        id={`${id}-code`}
        label="Siguiente carta"
        input={input}
        keypad={keypad}
        onAdd={add}
        help={pack.length > 0 ? "Pulsa una carta del sobre para quitarla." : undefined}
      />
      {keypad && <Keypad input={input} onAdd={add} />}

      {error && (
        <p role="alert" className="text-sm leading-snug text-danger">
          {error}
        </p>
      )}

      {pack.length > 0 && (
        <p className="text-center text-sm text-muted-ink lg:text-left">
          {summary(fresh, repeated)}
        </p>
      )}
      <button
        type="button"
        onClick={submit}
        disabled={pack.length === 0 || pending}
        className={btnGold}
      >
        {pending
          ? "Guardando…"
          : pack.length === 0
            ? "Guardar cartas"
            : `Guardar ${pack.length} ${pack.length === 1 ? "carta" : "cartas"}`}
      </button>
    </>
  );
}

function summary(fresh: number, repeated: number) {
  const parts = [];
  if (fresh > 0) parts.push(`${fresh} ${fresh === 1 ? "nueva" : "nuevas"} para tu álbum`);
  if (repeated > 0) parts.push(`${repeated} ${repeated === 1 ? "repetida" : "repetidas"} para cambiar`);
  return `${parts.join(" y ")}.`;
}

export function AlbumSkeleton() {
  return (
    <div aria-label="Cargando" className="relative flex flex-col gap-4 px-4 pt-4.5 lg:px-9 lg:pt-7.5">
      <div className="h-8 w-40 animate-pulse rounded-lg bg-parchment/10" />
      <div className="h-2 animate-pulse rounded-full bg-parchment/10" />
      <div className="grid grid-cols-6 gap-x-[7px] gap-y-2 sm:grid-cols-[repeat(auto-fill,minmax(56px,1fr))]">
        {Array.from({ length: 36 }, (_, i) => (
          <div key={i} className="h-[70px] animate-pulse rounded-md bg-parchment/8 lg:h-[76px]" />
        ))}
      </div>
    </div>
  );
}
