"use client";

import { cn } from "cn";
import { Check } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";

import type { ActionState } from "../actions";

/**
 * "Did you hand the cards over?" for one accepted trade. Either member can
 * mark it, and undo it. Shows the change at once and saves it behind.
 */
export function ExchangeToggle({
  exchanged: saved,
  markedBy,
  onTable = false,
  setExchanged,
}: {
  exchanged: boolean;
  /** Who marked it, as UI copy ("ti", "Marcos"), when it is marked. */
  markedBy: string | null;
  /** Drawn on the table (dark) instead of on parchment. */
  onTable?: boolean;
  setExchanged: (exchanged: boolean) => Promise<ActionState>;
}) {
  const [exchanged, setOptimistic] = useOptimistic(saved);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const toggle = (next: boolean) => {
    setError(null);
    startTransition(async () => {
      setOptimistic(next);
      const result = await setExchanged(next);
      if (result.error) setError(result.error);
    });
  };

  const muted = onTable ? "text-muted-table" : "text-muted-ink";
  return (
    <div className="flex flex-col items-start gap-1">
      {exchanged ? (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="flex items-center gap-1.5 rounded-full bg-ok px-2.5 py-1 text-[13px] font-extrabold text-white">
            <Check aria-hidden="true" className="size-3.5" strokeWidth={3.2} />
            Cartas entregadas
          </span>
          {markedBy && !pending && (
            <span className={cn("text-[13px]", muted)}>
              {markedBy === "tú" ? "Lo marcaste tú" : `Lo marcó ${markedBy}`}
            </span>
          )}
          <button
            type="button"
            onClick={() => toggle(false)}
            disabled={pending}
            className={cn(
              "text-[13px] font-bold underline underline-offset-4 disabled:opacity-60",
              onTable ? "text-parchment" : "text-ink",
            )}
          >
            Deshacer
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => toggle(true)}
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
      )}
      {error && (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
