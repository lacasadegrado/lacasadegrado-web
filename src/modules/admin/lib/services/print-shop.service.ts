import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/common/lib/db";
import { printShopSettings } from "@/common/lib/db/schema";

import type { PrintShopSettingsInput } from "../schemas/print.schema";
import type { PrintShopContact } from "../types/print.types";

const EMPTY_CONTACT: PrintShopContact = {
  name: null,
  email: null,
  whatsapp: null,
  defaultNote: null,
};

export async function getPrintShopSettings(): Promise<PrintShopContact> {
  const [row] = await db
    .select({
      name: printShopSettings.name,
      email: printShopSettings.email,
      whatsapp: printShopSettings.whatsapp,
      defaultNote: printShopSettings.defaultNote,
    })
    .from(printShopSettings)
    .where(eq(printShopSettings.id, 1))
    .limit(1);

  return row ?? EMPTY_CONTACT;
}

export async function savePrintShopSettings(
  adminId: string,
  input: PrintShopSettingsInput,
): Promise<void> {
  await db
    .insert(printShopSettings)
    .values({
      id: 1,
      name: input.name,
      email: input.email,
      whatsapp: input.whatsapp,
      defaultNote: input.defaultNote,
      updatedBy: adminId,
    })
    .onConflictDoUpdate({
      target: printShopSettings.id,
      set: {
        name: input.name,
        email: input.email,
        whatsapp: input.whatsapp,
        defaultNote: input.defaultNote,
        updatedBy: adminId,
      },
    });
}
