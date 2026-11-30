import type { Metadata } from "next";
import { Suspense } from "react";

import { TableWatermark } from "@/components/board";
import { getCurrentUser } from "@/lib/auth";
import { getCollectionConfig } from "@/lib/collections";
import { getAlbum } from "@/server/album";
import { getCollection } from "@/server/collections";
import { getCardStock } from "@/server/queries";

import { addPackAction, setCopiesAction } from "../actions";
import { Album, AlbumSkeleton } from "./album-client";

export const metadata: Metadata = { title: "Mi álbum" };

/** Your private record of the cards you own. Nobody else can see it. */
export default function AlbumPage({ params }: PageProps<"/c/[slug]/album">) {
  return (
    <main className="relative flex flex-1 flex-col overflow-hidden pb-40 lg:pb-10">
      <TableWatermark />
      <Suspense fallback={<AlbumSkeleton />}>
        <AlbumContent params={params} />
      </Suspense>
    </main>
  );
}

async function AlbumContent({ params }: { params: PageProps<"/c/[slug]/album">["params"] }) {
  const { slug } = await params;
  const [user, collection] = await Promise.all([getCurrentUser(), getCollection(slug)]);
  const [copies, stock] = await Promise.all([
    getAlbum(user.id, collection.id),
    getCardStock(collection.id, user.id),
  ]);
  const codes = getCollectionConfig(slug)?.codes ?? [];

  return (
    <Album
      slug={slug}
      codes={[...codes]}
      copies={copies}
      stock={stock}
      addPack={addPackAction.bind(null, slug)}
      setCopies={setCopiesAction.bind(null, slug)}
    />
  );
}
