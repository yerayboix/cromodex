"use client";

import { cn } from "cn";
import { Lock } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { albumStatus, joinCodes } from "@/components/card-utils";
import { BigCard, HandCard, MiniCards } from "@/components/cards";
import { useTradeWindow } from "@/components/collection-context";
import { SwapIcon } from "@/components/icons";
import { Modal, SheetHandle } from "@/components/modal";
import { btnDanger, btnGhost } from "@/components/ui-classes";
import { paths } from "@/lib/paths";
import { weekTimeLabel } from "@/lib/trade-window";
import type { NegotiationView } from "@/server/queries";

import {
  acceptOfferAction,
  rejectOfferAction,
  withdrawNegotiationAction,
  type ActionState,
} from "@/app/(app)/c/[slug]/actions";

type Preview = {
  otherOffers: number;
  /** Your own offers that accepting cancels (they give the same cards). */
  conflicts: { code: string; cards: string[] }[];
  /** Your own listings that accepting takes off the table. */
  released: string[];
} | null;

type Props = {
  slug: string;
  listingId: string;
  listingCode: string;
  negotiation: NegotiationView;
  preview: Preview;
  /** Your album codes for the marks on cards you would receive, or null. */
  albumCodes: string[] | null;
};

/** Accept, counter and reject when it is my turn; otherwise, leave. */
export function NegotiationActions(props: Props) {
  const { slug, listingId, negotiation: n } = props;
  const [dialog, setDialog] = useState<"accept" | "reject" | "leave" | null>(null);
  const close = () => setDialog(null);
  // Outside the trade window you can still counter or reject, not accept.
  const window = useTradeWindow();
  const closed = window?.enabled === true && !window.open;

  return (
    <>
      {n.myTurn ? (
        <div className="flex flex-col gap-1.5">
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setDialog("accept")}
            disabled={closed}
            aria-describedby={closed ? `window-${n.id}` : undefined}
            className="h-11 rounded-[10px] bg-table text-[15px] font-extrabold text-parchment disabled:cursor-not-allowed disabled:opacity-45"
          >
            Aceptar
          </button>
          <Link
            href={paths.counter(slug, listingId, n.id)}
            className="flex h-11 items-center justify-center rounded-[10px] border-[1.5px] border-ink text-[15px] font-bold"
          >
            Contraofertar
          </Link>
          <button
            type="button"
            onClick={() => setDialog("reject")}
            className="h-11 rounded-[10px] text-[15px] font-bold text-danger hover:bg-danger/5"
          >
            Rechazar
          </button>
        </div>
        {closed && window?.enabled && (
          <p id={`window-${n.id}`} className="flex items-center gap-1.5 text-[13px] text-muted-ink">
            <Lock aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.6} />
            Podrás aceptar {weekTimeLabel(window.next)}, cuando abra la ventana de tratos.
          </p>
        )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setDialog("leave")}
          className="h-9 self-start text-sm font-bold text-danger"
        >
          {n.myRole === "owner" ? "Retirarte de esta negociación" : "Retirar tu oferta"}
        </button>
      )}

      <Modal open={dialog === "accept"} onClose={close} labelledBy={`accept-${n.id}`} describedBy={`accept-warning-${n.id}`}>
        <AcceptDialog {...props} onClose={close} />
      </Modal>
      <Modal open={dialog === "reject"} onClose={close} labelledBy={`reject-${n.id}`} alert placement="center">
        <RejectDialog {...props} onClose={close} />
      </Modal>
      <Modal open={dialog === "leave"} onClose={close} labelledBy={`leave-${n.id}`} alert placement="center">
        <LeaveDialog {...props} onClose={close} />
      </Modal>
    </>
  );
}

function ErrorLine({ state }: { state: ActionState }) {
  return state.error ? (
    <p role="alert" className="text-sm text-danger">
      {state.error}
    </p>
  ) : null;
}

function AcceptDialog({
  slug,
  listingCode,
  negotiation: n,
  preview,
  albumCodes,
  onClose,
}: Props & { onClose: () => void }) {
  const [state, action, pending] = useActionState<ActionState>(
    () => acceptOfferAction(slug, n.id),
    {},
  );
  const asOwner = n.myRole === "owner";
  const title = asOwner ? `Aceptar la oferta ${n.alias}` : "Aceptar la contraoferta";
  const handCards = (
    <div className="flex items-center [&>*:not(:first-child)]:-ml-4 [&>*:nth-child(odd)]:-rotate-6 [&>*:nth-child(even)]:rotate-5">
      {n.cards.map((c, i) => (
        <HandCard
          key={`${c}-${i}`}
          code={c}
          size="sm"
          inAlbum={asOwner ? albumStatus(albumCodes, c) : null}
        />
      ))}
    </div>
  );
  const listingCard = <BigCard code={listingCode} size="sm" className={asOwner ? "-rotate-4" : "rotate-3"} />;
  const others = preview?.otherOffers ?? 0;
  const conflicts = preview?.conflicts ?? [];
  const released = preview?.released ?? [];

  return (
    <form action={action} className="flex flex-col gap-4 px-5 pt-3 pb-6 lg:gap-4 lg:px-7 lg:pt-6.5 lg:pb-5.5">
      <SheetHandle />
      <h2 id={`accept-${n.id}`} className="font-display text-2xl leading-tight lg:text-[26px]">
        {title}
      </h2>

      <div className="bg-chart-fine grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl px-2.5 py-4.5 text-parchment">
        <div className="flex flex-col items-center gap-2">
          <div className="flex min-h-[112px] items-center">{asOwner ? listingCard : handCards}</div>
          <span className="text-[13px] text-muted-table">Das</span>
        </div>
        <SwapIcon className="mb-6 size-[26px] text-muted-table" />
        <div className="flex flex-col items-center gap-2">
          <div className="flex min-h-[112px] items-center">{asOwner ? handCards : listingCard}</div>
          <span className="text-[13px] text-muted-table">Recibes</span>
        </div>
      </div>

      <div
        id={`accept-warning-${n.id}`}
        className="flex flex-col gap-1 rounded-[14px] border-[1.5px] border-danger bg-danger-soft px-4 py-3.5 text-danger-ink"
      >
        <p className="text-base leading-snug font-extrabold">Esta acción no se puede deshacer.</p>
        <p className="text-[15px] leading-[1.45]">
          Al aceptar se revelará públicamente quiénes participan en el intercambio.
        </p>
      </div>

      {(others > 0 || conflicts.length > 0 || released.length > 0) && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-extrabold">Además</span>
          <ul className="flex list-disc flex-col gap-1 pl-4.5 text-sm leading-[1.45] text-[#4f3f2e]">
            {others > 0 && (
              <li>
                {asOwner
                  ? others === 1
                    ? `Se cancelará la otra oferta por tu ${listingCode}.`
                    : `Se cancelarán las otras ${others} ofertas por tu ${listingCode}.`
                  : others === 1
                    ? `Se cancelará la otra oferta por esta carta ${listingCode}.`
                    : `Se cancelarán las otras ${others} ofertas por esta carta ${listingCode}.`}
              </li>
            )}
            {released.map((code, i) => (
              <li key={`r${i}`}>
                Se retirará tu {code} de la mesa: ya no te quedarán repetidas libres para darla.
              </li>
            ))}
            {conflicts.map((c, i) => (
              <li key={i}>
                Se cancelará tu oferta por un {c.code}, porque en ella también das{" "}
                {c.cards.length === 1 ? "el" : "los"} {joinCodes(c.cards)}.
              </li>
            ))}
          </ul>
        </div>
      )}

      <ErrorLine state={state} />

      <div className="flex flex-col gap-2 lg:flex-row-reverse lg:justify-start">
        <button type="submit" disabled={pending} className={cn(btnDanger, "h-14 text-[17px] lg:h-[52px] lg:text-base")}>
          {pending ? "Aceptando…" : "Aceptar intercambio"}
        </button>
        <button type="button" onClick={onClose} className={btnGhost}>
          Volver sin aceptar
        </button>
      </div>
    </form>
  );
}

function RejectDialog({
  slug,
  listingId,
  listingCode,
  negotiation: n,
  albumCodes,
  onClose,
}: Props & { onClose: () => void }) {
  const [state, action, pending] = useActionState<ActionState>(
    () => rejectOfferAction(slug, listingId, n.id),
    {},
  );
  const asOwner = n.myRole === "owner";
  return (
    <form action={action} className="flex flex-col gap-3.5 px-5 pt-5.5 pb-4 lg:px-7 lg:pt-6.5 lg:pb-5.5">
      <h2 id={`reject-${n.id}`} className="font-display text-[22px] leading-tight lg:text-2xl">
        {asOwner ? `Rechazar la oferta ${n.alias}` : "Rechazar la contraoferta"}
      </h2>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-ink">
        <span>{asOwner ? "Te daban" : "Te pedían"}</span>
        <MiniCards codes={n.cards} albumCodes={asOwner ? albumCodes : null} />
        <span>{asOwner ? `por tu ${listingCode}` : `por el ${listingCode}`}</span>
      </div>
      <p className="text-[15px] leading-normal">
        La negociación se cerrará y desaparecerá de la mesa. No queda nada en el registro.
      </p>
      <ErrorLine state={state} />
      <div className="flex flex-col gap-1.5 pt-1 lg:flex-row-reverse">
        <button type="submit" disabled={pending} className={btnDanger}>
          {pending ? "Rechazando…" : asOwner ? "Rechazar oferta" : "Rechazar contraoferta"}
        </button>
        <button type="button" onClick={onClose} className={btnGhost}>
          Volver
        </button>
      </div>
    </form>
  );
}

function LeaveDialog({
  slug,
  listingId,
  listingCode,
  negotiation: n,
  onClose,
}: Props & { onClose: () => void }) {
  const [state, action, pending] = useActionState<ActionState>(
    () => withdrawNegotiationAction(slug, listingId, n.id),
    {},
  );
  const asOwner = n.myRole === "owner";
  return (
    <form action={action} className="flex flex-col gap-3.5 px-5 pt-5.5 pb-4 lg:px-7 lg:pt-6.5 lg:pb-5.5">
      <h2 id={`leave-${n.id}`} className="font-display text-[22px] leading-tight lg:text-2xl">
        {asOwner ? `Retirarte de la oferta ${n.alias}` : `Retirar tu oferta por el ${listingCode}`}
      </h2>
      <p className="text-[15px] leading-normal">
        {asOwner
          ? `Dejarás de negociar esta oferta por tu ${listingCode}. Tu carta sigue en la mesa.`
          : "Tu oferta desaparecerá de la mesa. Puedes volver a ofertar cuando quieras."}{" "}
        No queda nada en el registro.
      </p>
      <ErrorLine state={state} />
      <div className="flex flex-col gap-1.5 pt-1 lg:flex-row-reverse">
        <button type="submit" disabled={pending} className={btnDanger}>
          {pending ? "Retirando…" : asOwner ? "Retirarme" : "Retirar oferta"}
        </button>
        <button type="button" onClick={onClose} className={btnGhost}>
          Volver
        </button>
      </div>
    </form>
  );
}

