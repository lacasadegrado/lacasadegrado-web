import type { Metadata } from "next";

import { PRINT_BATCH_TOKEN_REGEX } from "@/modules/admin/lib/schemas/print.schema";
import { getPublicPrintBatch } from "@/modules/admin/lib/services/print-batch.service";
import { PublicPrintBatchScreen } from "@/modules/admin/screens/public-print-batch-screen";

/** Shared by link only: keep print-shop pages out of search results. */
export async function generateMetadata(props: PageProps<"/p/[token]">): Promise<Metadata> {
  const { token } = await props.params;
  const lookup = PRINT_BATCH_TOKEN_REGEX.test(token) ? await getPublicPrintBatch(token) : null;
  return {
    title: lookup && lookup.status === "active" ? lookup.batch.title : "Lote de impresión",
    robots: { index: false, follow: false },
  };
}

export default async function Page(props: PageProps<"/p/[token]">) {
  const { token } = await props.params;
  return <PublicPrintBatchScreen token={token} />;
}
