import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Máximo ${max} caracteres.` })
    .transform((value) => (value ? value : null));

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .refine((value) => !value || z.email().safeParse(value).success, {
    error: "Escribe un correo válido.",
  })
  .transform((value) => (value ? value : null));

/** Normalizes Venezuelan local numbers (0412...) to wa.me format (58412...). */
function normalizeWhatsApp(raw: string): string {
  const digits = raw.replace(/[\s\-().+]/g, "");
  if (!digits) return "";
  if (/^0\d{10}$/.test(digits)) return `58${digits.slice(1)}`;
  return digits;
}

const optionalWhatsApp = z
  .string()
  .trim()
  .transform(normalizeWhatsApp)
  .refine((value) => !value || /^\d{8,15}$/.test(value), {
    error: "Escribe un número válido con código de país (ej. 584121234567).",
  })
  .transform((value) => (value ? value : null));

export const printShopSettingsSchema = z.object({
  name: optionalText(120),
  email: optionalEmail,
  whatsapp: optionalWhatsApp,
  defaultNote: optionalText(500),
});

export const createPrintBatchSchema = z
  .object({
    orderIds: z
      .array(z.uuid({ error: "Pedido no válido." }))
      .min(1, { error: "Elige al menos un pedido." })
      .max(100, { error: "Máximo 100 pedidos por lote." })
      .transform((ids) => [...new Set(ids)]),
    title: z
      .string()
      .trim()
      .min(2, { error: "Escribe un nombre para el lote." })
      .max(120, { error: "Máximo 120 caracteres." }),
    note: optionalText(500),
    expiresInDays: z.coerce
      .number({ error: "Elige los días de vigencia." })
      .int()
      .min(1, { error: "Mínimo 1 día." })
      .max(60, { error: "Máximo 60 días." }),
    sendEmail: z.boolean().default(false),
    recipientEmail: optionalEmail,
  })
  .refine((data) => !data.sendEmail || Boolean(data.recipientEmail), {
    path: ["recipientEmail"],
    message: "Escribe el correo de la imprenta para enviarlo.",
  });

export const sendPrintBatchEmailSchema = z.object({
  batchId: z.uuid(),
  recipientEmail: z.email({ error: "Escribe un correo válido." }).trim().toLowerCase(),
});

export const batchIdSchema = z.object({
  batchId: z.uuid(),
});

export const extendPrintBatchSchema = z.object({
  batchId: z.uuid(),
  extraDays: z.coerce.number().int().min(1).max(60).default(7),
});

export const PRINT_BATCH_TOKEN_REGEX = /^[A-Za-z0-9_-]{20,80}$/;

export type PrintShopSettingsInput = z.infer<typeof printShopSettingsSchema>;
export type CreatePrintBatchInput = z.infer<typeof createPrintBatchSchema>;
