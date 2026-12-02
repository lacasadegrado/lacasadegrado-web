import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { AdminPrintDetailScreen } from "@/modules/admin/screens/admin-print-detail-screen";

export const metadata: Metadata = {
  title: "Fotos para imprimir",
};

export default async function Page(props: PageProps<"/admin/prints/[orderId]">) {
  const { orderId } = await props.params;
  if (!z.uuid().safeParse(orderId).success) notFound();
  return <AdminPrintDetailScreen orderId={orderId} />;
}
