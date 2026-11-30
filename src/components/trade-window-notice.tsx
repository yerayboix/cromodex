"use client";

import { cn } from "cn";
import { Lock } from "lucide-react";

import { useTradeWindow } from "@/components/collection-context";
import { weekTimeLabel } from "@/lib/trade-window";

/**
 * Whether trades can be accepted right now, at a glance. Shows nothing for
 * collections without a trade window.
 */
export function TradeWindowNotice({ className }: { className?: string }) {
  const state = useTradeWindow();
  if (!state?.enabled) return null;
  return (
    <p
      role="status"
      className={cn(
        "flex w-fit items-center gap-2 rounded-2xl py-1.5 pr-3.5 pl-2.5 text-[13px] font-bold lg:text-sm",
        state.open ? "bg-ok/90 text-white" : "bg-parchment/10 text-parchment",
        className,
      )}
    >
      {state.open ? (
        <span aria-hidden="true" className="relative flex size-2.5">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-white/70 motion-reduce:animate-none" />
          <span className="relative inline-flex size-2.5 rounded-full bg-white" />
        </span>
      ) : (
        <Lock aria-hidden="true" className="size-3.5 text-gold" strokeWidth={2.6} />
      )}
      {state.open ? (
        <span>Ventana de tratos abierta hasta {weekTimeLabel(state.next)}</span>
      ) : (
        <span>
          Ventana de tratos cerrada. Abre {weekTimeLabel(state.next)}
        </span>
      )}
    </p>
  );
}
