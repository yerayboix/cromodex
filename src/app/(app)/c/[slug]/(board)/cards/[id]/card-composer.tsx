"use client";

import { cn } from "cn";
import { X } from "lucide-react";
import { useActionState, useState } from "react";

import { BigCard, HandCard, MiniCard } from "@/components/cards";
import { CodeField, Keypad, useCodeInput, useKeypad } from "@/components/code-entry";
import { SwapIcon } from "@/components/icons";
import { StockNotice } from "@/components/stock-notice";
import { btnOutline, btnPrimary } from "@/components/ui-classes";
import { type CardStock, spareCopies, stockWarning, tableNote } from "@/lib/card-stock";
import { cardSortIndex } from "@/lib/collections";

import type { ActionState } from "@/app/(app)/c/[slug]/actions";
import { ComposerTitle } from "./panel";

const MAX_CARDS = 10;

async function noAction(): Promise<ActionState> {
  return {};
}

/**
 * Builds the list of cards the offerer gives: a new offer, or a counter
 * from either side. The listed card never changes.
 */
export function CardComposer({
  slug,
  title,
  intro,
  closeHref,
  listingCode,
  initialCards,
  /** "receive": the viewer gets the listed card (offerer); "give": owner. */
  listingSide,
  submitLabel,
  fieldLabel,
  action,
  stock,
  ownerMissing = null,
  separateAction,
  offeredAlone = [],
}: {
  /** Cards you already offer on their own for this card: left out of "each". */
  offeredAlone?: string[];
  /** Your album and trades, to warn when you offer cards you cannot spare. */
  stock?: Record<string, CardStock>;
  /** Your repeats the listing's owner lacks; null when they keep no album. */
  ownerMissing?: string[] | null;
  slug: string;
  title: string;
  intro?: string;
  closeHref: string;
  listingCode: string;
  initialCards: string[];
  listingSide: "receive" | "give";
  submitLabel: string;
  fieldLabel: string;
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  /** New offers only: one offer per card the owner lacks (reads "each"). */
  separateAction?: (prev: ActionState, formData: FormData) => Promise<ActionState>;
}) {
  const input = useCodeInput(slug);
  const keypad = useKeypad();
  // Each card keeps whether it was in the proposal we are answering.
  const [cards, setCards] = useState(() =>
    initialCards.map((code, i) => ({ key: `i${i}`, code, isNew: false })),
  );
  const [mainState, formAction, mainPending] = useActionState(action, {});
  const [eachState, eachAction, eachPending] = useActionState(separateAction ?? noAction, {});
  const pending = mainPending || eachPending;
  const state = eachState.error ? eachState : mainState;
  const [nextKey, setNextKey] = useState(0);
  const isCounter = initialCards.length > 0;

  const addCode = (code: string) => {
    if (cards.length >= MAX_CARDS) return;
    setCards((cs) => [...cs, { key: `n${nextKey}`, code, isNew: isCounter }]);
    setNextKey((k) => k + 1);
  };
  const add = () => {
    if (cards.length >= MAX_CARDS) return;
    const code = input.take();
    if (code) addCode(code);
  };
  // A removed card shrinks out before it leaves the hand.
  const [leaving, setLeaving] = useState<Set<string>>(new Set());
  const remove = (key: string) => {
    const drop = () => {
      setCards((cs) => cs.filter((c) => c.key !== key));
      setLeaving((l) => {
        const next = new Set(l);
        next.delete(key);
        return next;
      });
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return drop();
    setLeaving((l) => new Set(l).add(key));
    setTimeout(drop, 160);
  };

  // Only when you give the cards in the hand (you are the offerer).
  const counts = new Map<string, number>();
  for (const c of cards) counts.set(c.code, (counts.get(c.code) ?? 0) + 1);
  const warnings =
    stock && listingSide === "receive"
      ? [...counts].flatMap(([code, n]) => {
          const warning = stockWarning(stock, code, n, { offering: true });
          return warning ? [{ code, warning }] : [];
        })
      : [];
  // Copies taken from your table listings: fine, just say so.
  const notes =
    stock && listingSide === "receive"
      ? [...counts].flatMap(([code, n]) => {
          const note = tableNote(stock, code, n);
          return note ? [{ code, note }] : [];
        })
      : [];
  // The copies beyond what you can spare get a mark.
  const flagged = new Set<string>();
  for (const { code } of warnings) {
    const s = stock?.[code];
    const free = s ? spareCopies(s) : 0;
    cards
      .filter((c) => c.code === code)
      .slice(free)
      .forEach((c) => flagged.add(c.key));
  }

  // Your spare copies (table ones too), in album order, to add them without typing.
  const repeats =
    stock && listingSide === "receive"
      ? Object.entries(stock)
          .map(([code, s]) => ({ code, free: spareCopies(s), listed: Math.min(s.listed, spareCopies(s)) }))
          .filter((r) => r.free > 0 && r.code !== listingCode)
          // The ones the owner lacks first, then album order.
          .sort(
            (a, b) =>
              Number(ownerMissing?.includes(b.code) ?? false) -
                Number(ownerMissing?.includes(a.code) ?? false) ||
              cardSortIndex(slug, a.code) - cardSortIndex(slug, b.code),
          )
      : [];
  // The repeats the owner lacks, to offer each one on its own.
  const each = separateAction
    ? repeats
        .filter((r) => ownerMissing?.includes(r.code) && !offeredAlone.includes(r.code))
        .slice(0, MAX_CARDS)
        .map((r) => r.code)
    : [];
  // Of the ones the owner lacks, how many you already offer on their own.
  const alreadyAlone = separateAction
    ? repeats.filter((r) => ownerMissing?.includes(r.code) && offeredAlone.includes(r.code)).length
    : 0;

  const hand = (
    <div className="flex flex-wrap items-center justify-center gap-y-3 px-1">
      {cards.length === 0 ? (
        <span className="flex h-[92px] w-[66px] items-center justify-center rounded-lg border-2 border-dashed border-outline text-center text-xs text-muted-table">
          Añade una carta
        </span>
      ) : (
        cards.map((c, i) => (
          <button
            key={c.key}
            type="button"
            onClick={() => remove(c.key)}
            disabled={leaving.has(c.key)}
            aria-label={`Quitar el ${c.code}${c.isNew ? ", añadida por ti" : ""}`}
            className={cn(
              "relative",
              i > 0 && "-ml-3.5",
              i % 2 === 0 ? "-rotate-6" : "rotate-6",
              // Cards you add hop into the hand; the ones you remove shrink out.
              c.key.startsWith("n") && "motion-safe:animate-[card-in_220ms_cubic-bezier(.2,.8,.2,1)]",
              leaving.has(c.key) && "motion-safe:animate-[card-out_160ms_ease-in_forwards]",
            )}
            style={{ zIndex: i }}
          >
            <HandCard
              code={c.code}
              isNew={c.isNew}
              size={cards.length > 3 ? "sm" : "md"}
              className={cn(flagged.has(c.key) && "outline-2 outline-offset-2 outline-[#e9a23a]")}
            />
            {flagged.has(c.key) && (
              <span
                aria-hidden="true"
                className="absolute -bottom-2 -left-2 flex size-[22px] items-center justify-center rounded-full border-2 border-parchment bg-[#e9a23a] text-xs font-black text-ink"
              >
                !
              </span>
            )}
            <span
              aria-hidden="true"
              className="absolute -top-2 -right-2 flex size-[22px] items-center justify-center rounded-full border-2 border-parchment bg-ink text-parchment"
            >
              <X className="size-3" strokeWidth={3.4} />
            </span>
          </button>
        ))
      )}
    </div>
  );
  const listingCard = <BigCard code={listingCode} size="sm" className="w-[92px] [--h:124px]" />;
  const handLabel =
    listingSide === "give"
      ? "Pides (pulsa una para quitarla)"
      : "Das (pulsa una para quitarla)";

  return (
    <form action={formAction} className="flex flex-1 flex-col">
      <div className="flex flex-col gap-3 px-1.5 pt-2.5 pb-4 lg:bg-chart-fine lg:px-5.5 lg:pt-3.5 lg:pb-5.5">
        <ComposerTitle href={closeHref}>{title}</ComposerTitle>
        {intro && <p className="px-3.5 text-sm leading-[1.45] text-muted-table lg:px-0">{intro}</p>}
        <section
          aria-label="El intercambio"
          className="grid grid-cols-[auto_auto_1fr] items-center justify-center gap-3 px-3.5 lg:px-0"
        >
          <div className="flex flex-col items-center gap-2">
            {listingCard}
            <span className="text-[13px] text-muted-table">
              {listingSide === "give" ? "Das" : "Recibes"}
            </span>
          </div>
          <SwapIcon className="mb-6 size-7 text-muted-table" />
          <div className="flex min-w-0 flex-col items-center gap-2">
            <div className="flex min-h-[130px] items-center">{hand}</div>
            <span className="text-center text-[13px] text-muted-table">
              {isCounter && listingSide === "give" ? "Pides (en amarillo, lo nuevo)" : handLabel}
            </span>
          </div>
        </section>
      </div>

      <div className="flex flex-1 flex-col gap-3 rounded-t-[22px] bg-parchment px-5 pt-4.5 pb-5 text-ink lg:rounded-none lg:px-5.5 lg:pt-5">
        {cards.map((c) => (
          <input key={c.key} type="hidden" name="card" value={c.code} />
        ))}
        {repeats.length > 0 && (
          <section aria-labelledby="composer-repeats" className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id="composer-repeats" className="text-sm font-extrabold">
                Tus repetidas
              </h3>
              {ownerMissing && ownerMissing.length > 0 ? (
                <span className="flex items-center gap-1.5 text-xs text-muted-ink">
                  <span aria-hidden="true" className="size-2 rounded-full bg-ok" />
                  Le falta a quien la publica
                </span>
              ) : (
                <span className="text-xs text-muted-ink">Pulsa una para darla</span>
              )}
            </div>
            <ul className="-mx-5 flex gap-3 overflow-x-auto px-5 pt-2 pb-1 lg:-mx-5.5 lg:flex-wrap lg:overflow-visible lg:px-5.5">
              {repeats.map(({ code, free, listed }) => {
                const left = free - (counts.get(code) ?? 0);
                const off = left <= 0 || cards.length >= MAX_CARDS;
                const wanted = ownerMissing?.includes(code) ?? false;
                return (
                  <li key={code} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => addCode(code)}
                      disabled={off}
                      aria-label={`Dar el ${code}${wanted ? ", le falta a quien la publica" : ""}, te quedan ${Math.max(0, left)} repetidas${listed > 0 ? `, ${listed} en la mesa` : ""}`}
                      className="relative flex flex-col items-center gap-1 transition-[opacity,scale] active:scale-[0.94] disabled:opacity-40"
                    >
                      <MiniCard code={code} />
                      {wanted && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1 -left-1 size-3 rounded-full border-2 border-parchment bg-ok"
                        />
                      )}
                      {listed > 0 && (
                        <span aria-hidden="true" className="text-[10px] leading-none font-bold text-muted-ink">
                          {listed === free ? "en la mesa" : `${listed} en mesa`}
                        </span>
                      )}
                      <span
                        aria-hidden="true"
                        className="absolute -top-2 -right-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-parchment bg-ink px-1 text-[10px] font-black text-parchment"
                      >
                        ×{Math.max(0, left)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {(each.length >= 2 || (each.length === 1 && alreadyAlone > 0)) && (
              <div className="flex flex-col gap-1">
                {each.map((code) => (
                  <input key={code} type="hidden" name="each" value={code} />
                ))}
                <button
                  type="submit"
                  formAction={eachAction}
                  disabled={pending}
                  className={cn(btnOutline, "h-11 text-[15px]")}
                >
                  {eachPending
                    ? "Enviando…"
                    : each.length === 1
                      ? `Ofrecer también el ${each[0]} por separado`
                      : alreadyAlone > 0
                        ? `Ofrecer las otras ${each.length} por separado`
                        : `Ofrecer las ${each.length} que le faltan, por separado`}
                </button>
                <p className="text-xs leading-snug text-muted-ink">
                  {alreadyAlone > 0 &&
                    `Ya ofreces ${alreadyAlone === 1 ? "1 de ellas" : `${alreadyAlone} de ellas`} por separado. `}
                  {each.length === 1
                    ? "Es una oferta de una sola carta."
                    : `Haces ${each.length} ofertas de una carta cada una.`}{" "}
                  Si acepta una, las demás se cierran.
                </p>
              </div>
            )}
          </section>
        )}
        <CodeField
          id="composer-code"
          label={fieldLabel}
          input={input}
          onAdd={add}
          keypad={keypad}
          help={
            cards.length >= MAX_CARDS
              ? `Como mucho ${MAX_CARDS} cartas.`
              : "Puedes repetir carta si tienes varias copias."
          }
        />
        <Keypad input={input} onAdd={add} />
        {warnings.map(({ code, warning }) => (
          <StockNotice key={code} warning={warning} />
        ))}
        {notes.map(({ code, note }) => (
          <StockNotice key={`t${code}`} warning={note} />
        ))}
        {state.error && (
          <p role="alert" className="text-sm text-danger">
            {state.error}
          </p>
        )}
        <button
          type="submit"
          disabled={cards.length === 0 || pending}
          className={cn(btnPrimary, "mt-auto h-[54px] text-[17px]")}
        >
          {pending ? "Enviando…" : warnings.length > 0 ? `${submitLabel} igualmente` : submitLabel}
        </button>
      </div>
    </form>
  );
}
