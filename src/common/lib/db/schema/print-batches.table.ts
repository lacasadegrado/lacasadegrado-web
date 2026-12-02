import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { orders } from "./orders.table";
import { profiles } from "./profiles.table";

/**
 * A shareable print-shop batch grouping one or more paid print orders behind
 * an unguessable expiring token (`/p/[token]`). No login required for the lab;
 * every access checks `revoked_at is null` and `expires_at > now()`.
 */
export const printBatches = pgTable(
  "print_batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    token: text("token").notNull().unique(),
    title: text("title").notNull(),
    note: text("note"),
    recipientEmail: text("recipient_email"),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    downloadCount: integer("download_count").notNull().default(0),
    lastAccessedAt: timestamp("last_accessed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => profiles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("print_batches_created_at_idx").on(t.createdAt)],
).enableRLS();

export const printBatchOrders = pgTable(
  "print_batch_orders",
  {
    batchId: uuid("batch_id")
      .notNull()
      .references(() => printBatches.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
  },
  (t) => [
    uniqueIndex("print_batch_orders_batch_id_order_id_uq").on(t.batchId, t.orderId),
    index("print_batch_orders_order_id_idx").on(t.orderId),
  ],
).enableRLS();

export type PrintBatch = typeof printBatches.$inferSelect;
export type NewPrintBatch = typeof printBatches.$inferInsert;
export type PrintBatchOrder = typeof printBatchOrders.$inferSelect;
