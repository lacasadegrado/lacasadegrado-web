import { adminOrderPrintZipHandler } from "@/modules/admin/lib/handlers/print-download.handler";

export const maxDuration = 300;

export async function GET(
  _request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const { orderId } = await context.params;
  return adminOrderPrintZipHandler(orderId);
}
