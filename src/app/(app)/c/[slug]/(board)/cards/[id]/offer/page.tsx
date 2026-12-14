import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { getCurrentUser } from "@/lib/auth";
import { paths } from "@/lib/paths";
import { getCollection } from "@/server/collections";
import { spareCodes } from "@/lib/card-stock";
import { getCardStock, getListing, getOwnerMissing } from "@/server/queries";

import { makeOfferAction, makeSeparateOffersAction } from "@/app/(app)/c/[slug]/actions";
import { CardComposer } from "../card-composer";
import { ComposerSkeleton } from "../panel-skeleton";

export const metadata: Metadata = { title: "Hacer una oferta" };

export default function OfferPage({ params }: PageProps<"/c/[slug]/cards/[id]/offer">) {
  return (
    <Suspense fallback={<ComposerSkeleton />}>
      <Offer params={params} />
    </Suspense>
  );
}

async function Offer({
  params,
}: {
  params: PageProps<"/c/[slug]/cards/[id]/offer">["params"];
}) {
  const { slug, id } = await params;
  const [user, collection] = await Promise.all([getCurrentUser(), getCollection(slug)]);
  const [listing, stock] = await Promise.all([
    getListing(id, collection.id, user.id),
    getCardStock(collection.id, user.id),
  ]);
  if (!listing) notFound();
  // Your own card or one that left the table: back to the card page.
  if (listing.isMine || listing.status !== "active") redirect(paths.card(slug, id));
  const ownerMissing = await getOwnerMissing(id, collection.id, spareCodes(stock));
  // Cards you already offer on their own for this card (open offers).
  const offeredAlone = listing.negotiations
    .filter((n) => n.myRole === "offerer" && n.cards.length === 1)
    .map((n) => n.cards[0]);

  return (
    <CardComposer
      slug={slug}
      title={`Oferta por la carta ${listing.code}`}
      closeHref={paths.card(slug, id)}
      listingCode={listing.code}
      initialCards={[]}
      listingSide="receive"
      fieldLabel="Añadir una carta"
      submitLabel="Enviar oferta"
      action={makeOfferAction.bind(null, slug, id)}
      stock={stock}
      ownerMissing={ownerMissing}
      separateAction={makeSeparateOffersAction.bind(null, slug, id)}
      offeredAlone={offeredAlone}
    />
  );
}
