"use client";

import { cn } from "cn";
import { Check } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";

import { joinCodes } from "@/components/card-utils";
import { Modal, SheetHandle } from "@/components/modal";
import { btnDanger, btnGhost } from "@/components/ui-classes";

import type { ActionState } from "../actions";

type Status = "pending" | "exchanged" | "cancelled";

/**
 * Where an accepted trade stands for its two members: waiting for the
 * hand-over (mark it, or cancel), handed over (undo), or cancelled. Either
 * member can do any of it. Changes show at once and are saved behind.
 */
export function ExchangeToggle({
  status: saved,
  markedBy,
  cancelledBy,
  iAmOwner,
  otherName,
  give,
  receive,
  onTable = false,
  compact = false,
  setExchanged,
  cancel,
}: {
  /** One short line, for the trade cards in Mis tratos. */
  compact?: boolean;
  status: Status;
  /** Who marked the hand-over ("tú", "Marcos"), when it is marked. */
  markedBy: string | null;
  /** Who cancelled it ("tú", "Marcos"), when it is cancelled. */
  cancelledBy: string | null;
  iAmOwner: boolean;
  otherName: string;
  /** Codes the viewer gives and receives in this trade. */
  give: string[];
  receive: string[];
  /** Drawn on the table (dark) instead of on parchment. */
  onTable?: boolean;
  setExchanged: (exchanged: boolean) => Promise<ActionState>;
  cancel: () => Promise<ActionState>;
}) {
  const [status, setOptimistic] = useOptimistic(saved);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const run = (next: Status, action: () => Promise<ActionState>) => {
    setError(null);
    startTransition(async () => {
      setOptimistic(next);
      const result = await action();
      if (result.error) setError(result.error);
    });
  };

  const muted = onTable ? "text-muted-table" : "text-muted-ink";
  const ink = onTable ? "text-parchment" : "text-ink";
  const titleId = `cancel-${give.join("-")}-${receive.join("-")}`;

  const by = (who: string | null) => (who === "tú" ? "por ti" : who ? `por ${who}` : "");

  return (
    <div className={cn("flex flex-col gap-1", !compact && "items-start")}>
      {compact ? (
        // One quiet line for a card: the state on the left, the action on the right.
        <div className="flex min-h-8 items-center justify-between gap-2 text-[13px]">
          {status === "cancelled" ? (
            <span className={muted}>
              <span className="font-extrabold">Cancelado</span> {by(cancelledBy)}
            </span>
          ) : status === "exchanged" ? (
            <>
              <span className="flex min-w-0 items-center gap-1.5">
                <Check aria-hidden="true" className="size-4 shrink-0 text-ok" strokeWidth={3} />
                <span className="truncate">
                  <span className="font-extrabold text-ok">Entregado</span>{" "}
                  <span className={muted}>{!pending && by(markedBy)}</span>
                </span>
              </span>
              <button
                type="button"
                onClick={() => run("pending", () => setExchanged(false))}
                disabled={pending}
                className={cn("-mr-1.5 h-8 shrink-0 px-1.5 text-xs font-semibold underline underline-offset-2 disabled:opacity-60", muted)}
              >
                Deshacer
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => run("exchanged", () => setExchanged(true))}
                disabled={pending}
                className="flex h-8 items-center gap-1.5 rounded-full bg-ink px-3 text-[13px] font-extrabold text-parchment transition-transform active:scale-[0.96] disabled:opacity-60"
              >
                <Check aria-hidden="true" className="size-3.5" strokeWidth={3.2} />
                Marcar entregado
              </button>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                disabled={pending}
                className={cn("-mr-1.5 h-8 shrink-0 px-1.5 text-xs font-semibold hover:text-danger disabled:opacity-60", muted)}
              >
                Cancelar trato
              </button>
            </>
          )}
        </div>
      ) : status === "cancelled" ? (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="rounded-full bg-line px-2.5 py-1 text-[13px] font-extrabold text-ink">
            Cancelado
          </span>
          <span className={cn("text-[13px]", muted)}>
            {cancelledBy === "tú" ? "Lo cancelaste tú." : cancelledBy ? `Lo canceló ${cancelledBy}.` : ""}{" "}
            {iAmOwner ? `Tu ${give[0]} volvió a la mesa.` : `El ${receive[0]} volvió a la mesa.`}
          </span>
        </div>
      ) : status === "exchanged" ? (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="flex items-center gap-1.5 rounded-full bg-ok px-2.5 py-1 text-[13px] font-extrabold text-white">
            <Check aria-hidden="true" className="size-3.5" strokeWidth={3.2} />
            Cartas entregadas
          </span>
          {markedBy && !pending && (
            <span className={cn("text-[13px]", muted)}>
              {markedBy === "tú" ? "Lo marcaste tú." : `Lo marcó ${markedBy}.`} Ya está en tu álbum.
            </span>
          )}
          <button
            type="button"
            onClick={() => run("pending", () => setExchanged(false))}
            disabled={pending}
            className={cn("text-[13px] font-bold underline underline-offset-4 disabled:opacity-60", ink)}
          >
            Deshacer
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <button
            type="button"
            onClick={() => run("exchanged", () => setExchanged(true))}
            disabled={pending}
            className={cn(
              "flex h-10 items-center gap-1.5 rounded-[10px] border-[1.5px] px-3.5 text-sm font-extrabold disabled:opacity-60",
              onTable
                ? "border-outline text-parchment hover:bg-parchment/5"
                : "border-ink text-ink hover:bg-ink/5",
            )}
          >
            <Check aria-hidden="true" className="size-4" strokeWidth={3} />
            Marcar como entregado
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={pending}
            className={cn(
              "h-10 px-2.5 text-sm font-bold disabled:opacity-60",
              onTable ? "text-[#ff9aa8]" : "text-danger",
            )}
          >
            Cancelar trato
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}

      <Modal
        open={confirming}
        onClose={() => setConfirming(false)}
        labelledBy={titleId}
        alert
        placement="center"
      >
        <div className="flex flex-col gap-4 px-5 pt-5.5 pb-4 text-left lg:px-7 lg:pt-6.5 lg:pb-5.5">
          <SheetHandle />
          <h2 id={titleId} className="font-display text-[22px] leading-tight lg:text-2xl">
            Cancelar el trato con {otherName}
          </h2>
          <p className="rounded-xl bg-panel-2 px-3.5 py-2.5 text-sm text-muted-ink">
            Das {joinCodes(give.map((c) => `el ${c}`))}, recibes {joinCodes(receive.map((c) => `el ${c}`))}.
          </p>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-snug">
            <li>
              {iAmOwner
                ? `Tu ${give[0]} vuelve a la mesa, sin ofertas.`
                : `El ${receive[0]} vuelve a la mesa, sin ofertas.`}
            </li>
            <li>Las ofertas que se cerraron al aceptar no vuelven.</li>
            <li>Tu álbum no cambia: todavía no os habíais dado las cartas.</li>
            <li>Avisaremos a {otherName} y en el registro quedará como cancelado.</li>
          </ul>
          <div className="flex flex-col gap-1.5 pt-1 lg:flex-row-reverse">
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                run("cancelled", cancel);
              }}
              className={btnDanger}
            >
              Cancelar trato
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={btnGhost}>
              Volver
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
