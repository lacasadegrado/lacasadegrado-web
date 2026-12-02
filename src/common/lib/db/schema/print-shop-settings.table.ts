import { sql } from "drizzle-orm";
import { check, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { profiles } from "./profiles.table";

/**
 * Saved contact and default instructions for the print lab. Single row (id = 1).
 * Pre-fills the "Enviar a imprenta" dialog and WhatsApp/email shortcuts.
 */
export const printShopSettings = pgTable(
  "print_shop_settings",
  {
    id: smallint("id").primaryKey().default(1),
    name: text("name"),
    email: text("email"),
    whatsapp: text("whatsapp"),
    defaultNote: text("default_note"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    updatedBy: uuid("updated_by").references(() => profiles.id, { onDelete: "set null" }),
  },
  (t) => [check("print_shop_settings_single_row", sql`${t.id} = 1`)],
).enableRLS();

export type PrintShopSettings = typeof printShopSettings.$inferSelect;
