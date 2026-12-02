import { publicBatchZipHandler } from "@/modules/admin/lib/handlers/public-print-batch.handler";

export const maxDuration = 300;

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  return publicBatchZipHandler(request, token);
}
