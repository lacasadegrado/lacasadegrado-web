import { boolean, date, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** A graduation ceremony or session the photographer shot. */
export const events = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  institution: text("institution").notNull(),
  /** Optional: some events are created before the date is set. */
  eventDate: date("event_date", { mode: "string" }),
  slug: text("slug").notNull().unique(),
  /**
   * Days after each photo is uploaded during which it can be bought printed.
   * Null = no limit; 0 = digital-only. Intentionally has no DB default so
   * existing events stay unlimited while new ones default to 5 in the UI.
   */
  printWindowDays: integer("print_window_days"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}).enableRLS();

export type Event = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;
