import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";

import { getPresignedGetUrl } from "@/common/lib/storage/storage.service";
import { attachmentDisposition } from "@/modules/purchases/lib/utils/filename.util";

import { getAdminUser } from "../services/admin-access.service";
import { listBatchPrintKeysAsAdmin } from "../services/print-batch.service";
import { getOrderPrintPhotoKey, listOrderPrintPhotoKeys } from "../services/print.service";
import { buildPrintManifest, streamPrintZipResponse } from "../utils/print-zip.util";

const NO_STORE = { "Cache-Control": "private, no-store" };
const DOWNLOAD_TTL_SECONDS = 60;

/** GET /api/admin/prints/[orderId]/photos/[photoId] — admin-only original download. */
export async function adminPrintPhotoDownloadHandler(
  orderId: string,
  photoId: string,
): Promise<Response> {
  const admin = await getAdminUser();
  if (!admin) return new NextResponse(null, { status: 403, headers: NO_STORE });

  if (!z.uuid().safeParse(orderId).success || !z.uuid().safeParse(photoId).success) {
    return new NextResponse(null, { status: 404, headers: NO_STORE });
  }

  const key = await getOrderPrintPhotoKey(orderId, photoId);
  if (!key) return new NextResponse(null, { status: 404, headers: NO_STORE });

  const url = await getPresignedGetUrl(key.originalKey, {
    expiresInSeconds: DOWNLOAD_TTL_SECONDS,
    contentDisposition: attachmentDisposition(key.originalFilename),
  });
  return NextResponse.redirect(url, { status: 302, headers: NO_STORE });
}

/** GET /api/admin/prints/[orderId]/zip — streams all print originals of one order. */
export async function adminOrderPrintZipHandler(orderId: string): Promise<Response> {
  const admin = await getAdminUser();
  if (!admin) return new NextResponse(null, { status: 403, headers: NO_STORE });

  if (!z.uuid().safeParse(orderId).success) {
    return new NextResponse(null, { status: 404, headers: NO_STORE });
  }

  const items = await listOrderPrintPhotoKeys(orderId);
  if (items.length === 0) return new NextResponse(null, { status: 404, headers: NO_STORE });

  const shortId = orderId.slice(0, 8).toUpperCase();
  const manifestText = buildPrintManifest({
    title: `Pedido ${shortId}`,
    items,
  });

  return streamPrintZipResponse({
    items,
    zipFilename: `impresiones-pedido-${shortId}.zip`,
    manifestText,
    grouped: false,
  });
}

/** GET /api/admin/prints/batches/[batchId]/zip — streams a whole print batch as a sorted ZIP. */
export async function adminBatchPrintZipHandler(batchId: string): Promise<Response> {
  const admin = await getAdminUser();
  if (!admin) return new NextResponse(null, { status: 403, headers: NO_STORE });

  if (!z.uuid().safeParse(batchId).success) {
    return new NextResponse(null, { status: 404, headers: NO_STORE });
  }

  const batch = await listBatchPrintKeysAsAdmin(batchId);
  if (!batch || batch.items.length === 0) {
    return new NextResponse(null, { status: 404, headers: NO_STORE });
  }

  const orderCount = new Set(batch.items.map((item) => item.orderId)).size;
  const manifestText = buildPrintManifest({
    title: batch.title,
    note: batch.note,
    items: batch.items,
  });

  return streamPrintZipResponse({
    items: batch.items,
    zipFilename: `lote-impresiones-${batchId.slice(0, 8).toUpperCase()}.zip`,
    manifestText,
    grouped: orderCount > 1,
  });
}
