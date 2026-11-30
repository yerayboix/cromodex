import { X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getCurrentUser } from "@/lib/auth";
import { paths } from "@/lib/paths";
import { getCollection } from "@/server/collections";
import { getCardStock } from "@/server/queries";

import { PublishForm } from "./publish-form";

export const metadata: Metadata = { title: "Publicar carta" };

/**
 * Phones: a full-screen form. Desktop: a window over the board, which the
 * shared (board) layout keeps mounted behind it.
 */
export default function PublishPage({
  params,
  searchParams,
}: PageProps<"/c/[slug]/publish">) {
  return (
    <div className="flex flex-1 flex-col lg:fixed lg:inset-0 lg:z-30 lg:items-center lg:justify-center lg:bg-[rgb(4_22_33/0.62)]">
      <Suspense fallback={null}>
        <PublishContent params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PublishContent({
  params,
  searchParams,
}: {
  params: PageProps<"/c/[slug]/publish">["params"];
  searchParams: PageProps<"/c/[slug]/publish">["searchParams"];
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  // ?code=7 comes from "Publicar una repetida" in the album.
  const initialCode = typeof query.code === "string" ? query.code : "";
  const [user, collection] = await Promise.all([getCurrentUser(), getCollection(slug)]);
  const stock = await getCardStock(collection.id, user.id);
  return (
    <>
      <header className="flex items-center gap-1 pt-2.5 pr-3 pl-1.5 lg:hidden">
        <Link
          href={paths.board(slug)}
          aria-label="Cerrar sin publicar"
          className="flex size-11 items-center justify-center"
        >
          <X className="size-[22px]" strokeWidth={2.4} />
        </Link>
        <h1 className="font-display text-[21px]">Publicar carta</h1>
      </header>
      <section className="flex flex-1 flex-col lg:w-[820px] lg:flex-none lg:overflow-hidden lg:rounded-[20px] lg:bg-parchment lg:shadow-[0_6px_0_rgb(4_22_33/0.5)]">
        <PublishForm key={initialCode} slug={slug} initialCode={initialCode} stock={stock} />
      </section>
    </>
  );
}
