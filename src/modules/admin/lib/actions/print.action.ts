"use server";

import { revalidatePath } from "next/cache";

import { BUSINESS } from "@/common/lib/config/business.config";
import { getServerEnv } from "@/common/lib/config/env.config";
import { sendEmail } from "@/common/lib/email/email.service";
import { ORDERS_PATHS } from "@/modules/orders/lib/constants/orders.constants";
import { buildPrintDeliveredEmail } from "@/modules/orders/lib/utils/order-email.util";

import { ADMIN_PATHS } from "../constants/admin.constants";
import { markPrintsDeliveredSchema } from "../schemas/admin.schema";
import {
  batchIdSchema,
  createPrintBatchSchema,
  extendPrintBatchSchema,
  printShopSettingsSchema,
  sendPrintBatchEmailSchema,
} from "../schemas/print.schema";
import { requireAdmin } from "../services/admin-access.service";
import {
  createPrintBatch,
  extendPrintBatch,
  getBatchForAdminEmail,
  recordBatchEmailed,
  revokePrintBatch,
} from "../services/print-batch.service";
import { savePrintShopSettings } from "../services/print-shop.service";
import { markPrintsDelivered } from "../services/print.service";
import type { ActionState } from "../types/admin.types";
import { buildPrintBatchEmail } from "../utils/print-batch-email.util";
import { publicPrintBatchUrl } from "../utils/print-links.util";

export async function markPrintsDeliveredAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();

  const parsed = markPrintsDeliveredSchema.safeParse({ orderId: formData.get("orderId") });
  if (!parsed.success) return { status: "error", message: "Pedido no válido." };

  const result = await markPrintsDelivered(parsed.data.orderId);
  if (!result.ok) {
    return {
      status: "error",
      message:
        result.reason === "wrong_status"
          ? "Este pedido ya fue marcado como entregado o no está pagado. Recarga la lista."
          : "No encontramos el pedido.",
    };
  }

  const email = buildPrintDeliveredEmail({
    orderId: result.job.orderId,
    printCount: result.job.printCount,
    institution: result.job.institution,
    responsibilityDays: BUSINESS.print.responsibilityDays,
    appUrl: getServerEnv().NEXT_PUBLIC_APP_URL,
  });
  const sent = await sendEmail({ to: result.job.customerEmail, ...email });
  if (!sent) console.error("[admin] print delivered email not sent", { orderId: result.job.orderId });

  revalidatePath(ADMIN_PATHS.prints);
  revalidatePath(ADMIN_PATHS.printOrder(result.job.orderId));
  revalidatePath(ORDERS_PATHS.order(result.job.orderId));
  return { status: "success", message: "Entrega registrada. Avisamos a la persona por correo." };
}

export async function savePrintShopSettingsAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();

  const parsed = printShopSettingsSchema.safeParse({
    name: formData.get("name") ?? "",
    email: formData.get("email") ?? "",
    whatsapp: formData.get("whatsapp") ?? "",
    defaultNote: formData.get("defaultNote") ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { status: "error", message: "Revisa los campos marcados.", fieldErrors };
  }

  await savePrintShopSettings(admin.id, parsed.data);
  revalidatePath(ADMIN_PATHS.prints);
  return { status: "success", message: "Contacto de imprenta guardado." };
}

export type CreatePrintBatchActionResult =
  | {
      ok: true;
      batch: {
        id: string;
        token: string;
        url: string;
        title: string;
        note: string | null;
        photoCount: number;
        orderCount: number;
        emailed: boolean;
        recipientEmail: string | null;
      };
    }
  | { ok: false; message: string };

export async function createPrintBatchAction(input: {
  orderIds: string[];
  title: string;
  note: string;
  expiresInDays: number;
  sendEmail: boolean;
  recipientEmail: string;
}): Promise<CreatePrintBatchActionResult> {
  const admin = await requireAdmin();

  const parsed = createPrintBatchSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Revisa los datos del lote.",
    };
  }

  const created = await createPrintBatch(admin.id, {
    orderIds: parsed.data.orderIds,
    title: parsed.data.title,
    note: parsed.data.note,
    expiresInDays: parsed.data.expiresInDays,
    recipientEmail: parsed.data.recipientEmail,
  });
  if (!created.ok) return created;

  const appUrl = getServerEnv().NEXT_PUBLIC_APP_URL;
  const batchUrl = publicPrintBatchUrl(appUrl, created.batch.token);

  let emailed = false;
  if (parsed.data.sendEmail && parsed.data.recipientEmail) {
    const message = buildPrintBatchEmail({
      title: created.batch.title,
      batchUrl,
      photoCount: created.batch.photoCount,
      orderCount: created.batch.orderCount,
      institutions: created.batch.institutions,
      note: created.batch.note,
      expiresAt: created.batch.expiresAt,
      appUrl,
    });
    emailed = await sendEmail({ to: parsed.data.recipientEmail, ...message });
    if (emailed) {
      await recordBatchEmailed(created.batch.id, parsed.data.recipientEmail);
    } else {
      console.error("[admin] print batch email not sent", { batchId: created.batch.id });
    }
  }

  revalidatePath(ADMIN_PATHS.prints);
  for (const orderId of parsed.data.orderIds) {
    revalidatePath(ADMIN_PATHS.printOrder(orderId));
  }

  return {
    ok: true,
    batch: {
      id: created.batch.id,
      token: created.batch.token,
      url: batchUrl,
      title: created.batch.title,
      note: created.batch.note,
      photoCount: created.batch.photoCount,
      orderCount: created.batch.orderCount,
      emailed,
      recipientEmail: parsed.data.recipientEmail,
    },
  };
}

export async function sendPrintBatchEmailAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();

  const parsed = sendPrintBatchEmailSchema.safeParse({
    batchId: formData.get("batchId"),
    recipientEmail: formData.get("recipientEmail"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Correo no válido.",
    };
  }

  const batch = await getBatchForAdminEmail(parsed.data.batchId);
  if (!batch) return { status: "error", message: "No encontramos el lote." };
  if (batch.status !== "active") {
    return { status: "error", message: "Este lote ya venció o fue revocado." };
  }

  const appUrl = getServerEnv().NEXT_PUBLIC_APP_URL;
  const batchUrl = publicPrintBatchUrl(appUrl, batch.token);
  const message = buildPrintBatchEmail({
    title: batch.title,
    batchUrl,
    photoCount: batch.photoCount,
    orderCount: batch.orderCount,
    institutions: batch.institutions,
    note: batch.note,
    expiresAt: batch.expiresAt,
    appUrl,
  });

  const sent = await sendEmail({ to: parsed.data.recipientEmail, ...message });
  if (!sent) {
    return { status: "error", message: "No pudimos enviar el correo. Intenta de nuevo." };
  }

  await recordBatchEmailed(batch.id, parsed.data.recipientEmail);
  revalidatePath(ADMIN_PATHS.prints);
  return { status: "success", message: `Correo enviado a ${parsed.data.recipientEmail}.` };
}

export async function revokePrintBatchAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();

  const parsed = batchIdSchema.safeParse({ batchId: formData.get("batchId") });
  if (!parsed.success) return { status: "error", message: "Lote no válido." };

  const ok = await revokePrintBatch(parsed.data.batchId);
  if (!ok) return { status: "error", message: "Este lote ya estaba revocado." };

  revalidatePath(ADMIN_PATHS.prints);
  return { status: "success", message: "Enlace revocado. La imprenta ya no puede abrirlo." };
}

export async function extendPrintBatchAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();

  const parsed = extendPrintBatchSchema.safeParse({
    batchId: formData.get("batchId"),
    extraDays: formData.get("extraDays") ?? 7,
  });
  if (!parsed.success) return { status: "error", message: "Datos no válidos." };

  const ok = await extendPrintBatch(parsed.data.batchId, parsed.data.extraDays);
  if (!ok) return { status: "error", message: "No pudimos extender este lote." };

  revalidatePath(ADMIN_PATHS.prints);
  return { status: "success", message: `Vigencia extendida ${parsed.data.extraDays} días.` };
}
