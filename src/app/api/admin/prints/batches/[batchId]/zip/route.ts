import { adminBatchPrintZipHandler } from "@/modules/admin/lib/handlers/print-download.handler";

export const maxDuration = 300;

export async function GET(
  _request: Request,
  context: { params: Promise<{ batchId: string }> },
) {
  const { batchId } = await context.params;
  return adminBatchPrintZipHandler(batchId);
}
