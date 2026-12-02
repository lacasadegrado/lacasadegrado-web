export function publicPrintBatchPath(token: string): string {
  return `/p/${token}`;
}

export function publicPrintBatchUrl(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/$/, "")}${publicPrintBatchPath(token)}`;
}

export function publicPrintBatchZipApi(token: string, orderId?: string): string {
  const base = `/api/print-batches/${token}/zip`;
  return orderId ? `${base}?orderId=${encodeURIComponent(orderId)}` : base;
}

export function publicPrintBatchPhotoViewApi(token: string, photoId: string): string {
  return `/api/print-batches/${token}/photos/${photoId}/view`;
}

export function publicPrintBatchPhotoDownloadApi(token: string, photoId: string): string {
  return `/api/print-batches/${token}/photos/${photoId}/download`;
}

export function buildPrintBatchWhatsAppUrl(input: {
  whatsapp: string | null;
  title: string;
  batchUrl: string;
  photoCount: number;
  orderCount: number;
  note?: string | null;
}): string {
  const photosLabel = `${input.photoCount} foto${input.photoCount === 1 ? "" : "s"}`;
  const ordersLabel = `${input.orderCount} pedido${input.orderCount === 1 ? "" : "s"}`;
  const lines = [
    `Hola! Te comparto el lote "${input.title}" de La Casa de Grado (${photosLabel}, ${ordersLabel}) para imprimir:`,
    input.batchUrl,
  ];
  if (input.note?.trim()) {
    lines.push("", `Instrucciones: ${input.note.trim()}`);
  }
  const text = encodeURIComponent(lines.join("\n"));
  return input.whatsapp
    ? `https://wa.me/${input.whatsapp}?text=${text}`
    : `https://wa.me/?text=${text}`;
}
