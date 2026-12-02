import { publicBatchPhotoDownloadHandler } from "@/modules/admin/lib/handlers/public-print-batch.handler";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string; photoId: string }> },
) {
  const { token, photoId } = await context.params;
  return publicBatchPhotoDownloadHandler(token, photoId);
}
