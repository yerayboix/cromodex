import { cn } from "cn";
import { Hourglass } from "lucide-react";

import { expiryLabel } from "@/lib/offer-expiry";

/**
 * How long an open offer has before it expires: muted most of the week,
 * highlighted on its last day.
 */
export function ExpiryTag({
  expiresAt,
  now = new Date(),
  className,
}: {
  expiresAt: Date;
  now?: Date;
  className?: string;
}) {
  const { text, soon } = expiryLabel(expiresAt, now);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs",
        soon ? "font-extrabold text-danger" : "font-semibold text-muted-ink",
        className,
      )}
    >
      <Hourglass aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.4} />
      <time dateTime={expiresAt.toISOString()}>{text}</time>
    </span>
  );
}
