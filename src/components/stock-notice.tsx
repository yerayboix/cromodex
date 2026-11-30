import { cn } from "cn";
import { Clock, Lock } from "lucide-react";

import type { stockWarning } from "@/lib/card-stock";

/**
 * A soft warning from your album when you publish or offer a card you
 * cannot spare (on its way to you, committed, or not in your album).
 */
export function StockNotice({
  warning,
}: {
  warning: NonNullable<ReturnType<typeof stockWarning>>;
}) {
  const Icon = warning.tone === "incoming" ? Clock : Lock;
  return (
    <p
      role="status"
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-snug text-ink",
        warning.tone === "incoming"
          ? "border-[#8fd3b8] bg-[#e3f1ea]"
          : "border-[#e9c46a] bg-[#fbefc9]",
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn("mt-0.5 size-4 shrink-0", warning.tone === "incoming" ? "text-ok" : "text-[#8a5a10]")}
        strokeWidth={2.4}
      />
      <span>
        <strong>{warning.title}</strong> {warning.detail}
      </span>
    </p>
  );
}
