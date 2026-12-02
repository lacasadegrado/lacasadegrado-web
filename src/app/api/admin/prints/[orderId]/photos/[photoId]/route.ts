import { adminPrintPhotoDownloadHandler } from "@/modules/admin/lib/handlers/print-download.handler";

export async function GET(
  _request: Request,
  context: { params: Promise<{ orderId: string; photoId: string }> },
) {
  const { orderId, photoId } = await context.params;
  return adminPrintPhotoDownloadHandler(orderId, photoId);
}
