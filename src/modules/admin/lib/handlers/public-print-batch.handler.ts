import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";

import { getPresignedGetUrl } from "@/common/lib/storage/storage.service";
import { attachmentDisposition } from "@/modules/purchases/lib/utils/filename.util";

import { PRINT_BATCH_TOKEN_REGEX } from "../schemas/print.schema";
import {
  getPublicBatchPhotoKeys,
  listPublicBatchPrintKeys,
  recordPublicBatchPhotoDownload,
} from "../services/print-batch.service";
import { buildPrintManifest, streamPrintZipResponse } from "../utils/print-zip.util";

const NO_STORE = { "Cache-Control": "private, no-store" };
const VIEW_TTL_SECONDS = 120;
const DOWNLOAD_TTL_SECONDS = 60;

/** GET /api/print-batches/[token]/zip — streams the whole batch or one order (`?orderId=`). */
export async function publicBatchZipHandler(
  request: Request,
  token: string,
): Promise<Response> {
  if (!PRINT_BATCH_TOKEN_REGEX.test(token)) {
    return new NextResponse(null, { status: 404, headers: NO_STORE });
  }

  const orderId = new URL(request.url).searchParams.get("orderId") ?? undefined;
  if (orderId !== undefined && !z.uuid().safeParse(orderId).success) {
    return new NextResponse(null, { status: 404, headers: NO_STORE });
  }

  const batch = await listPublicBatchPrintKeys(token, orderId);
  if (!batch) return new NextResponse(null, { status: 404, headers: NO_STORE });

  const orderCount = new Set(batch.items.map((item) => item.orderId)).size;
  const manifestText = buildPrintManifest({
    title: orderId
      ? `${batch.title} · Pedido ${orderId.slice(0, 8).toUpperCase()}`
      : batch.title,
    note: batch.note,
    items: batch.items,
  });

  const zipFilename = orderId
    ? `impresiones-pedido-${orderId.slice(0, 8).toUpperCase()}.zip`
    : `lote-impresiones-${token.slice(0, 8)}.zip`;

  return streamPrintZipResponse({
    items: batch.items,
    zipFilename,
    manifestText,
    grouped: !orderId && orderCount > 1,
  });
}

/** GET /api/print-batches/[token]/photos/[photoId]/view — inline clean preview for the print lab. */
export async function publicBatchPhotoViewHandler(
  token: string,
  photoId: string,
): Promise<Response> {
  if (!PRINT_BATCH_TOKEN_REGEX.test(token) || !z.uuid().safeParse(photoId).success) {
    return new NextResponse(null, { status: 404, headers: NO_STORE });
  }

  const keys = await getPublicBatchPhotoKeys(token, photoId);
  if (!keys) return new NextResponse(null, { status: 404, headers: NO_STORE });

  const url = await getPresignedGetUrl(keys.cleanKey ?? keys.originalKey, {
    expiresInSeconds: VIEW_TTL_SECONDS,
    contentDisposition: "inline",
  });
  return NextResponse.redirect(url, { status: 302, headers: NO_STORE });
}

/** GET /api/print-batches/[token]/photos/[photoId]/download — original attachment for the print lab. */
export async function publicBatchPhotoDownloadHandler(
  token: string,
  photoId: string,
): Promise<Response> {
  if (!PRINT_BATCH_TOKEN_REGEX.test(token) || !z.uuid().safeParse(photoId).success) {
    return new NextResponse(null, { status: 404, headers: NO_STORE });
  }

  const keys = await getPublicBatchPhotoKeys(token, photoId);
  if (!keys) return new NextResponse(null, { status: 404, headers: NO_STORE });

  await recordPublicBatchPhotoDownload(keys.batchId);

  const url = await getPresignedGetUrl(keys.originalKey, {
    expiresInSeconds: DOWNLOAD_TTL_SECONDS,
    contentDisposition: attachmentDisposition(keys.originalFilename),
  });
  return NextResponse.redirect(url, { status: 302, headers: NO_STORE });
}
