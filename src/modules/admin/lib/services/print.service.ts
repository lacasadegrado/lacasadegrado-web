import "server-only";

import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/common/lib/db";
import {
  events,
  orderItems,
  orders,
  photos,
  printBatchOrders,
  printBatches,
  profiles,
} from "@/common/lib/db/schema";

import type {
  MarkDeliveredResult,
  PrintBatchStatus,
  PrintBatchSummary,
  PrintJob,
  PrintOrderDetail,
  PrintOrderPhoto,
} from "../types/print.types";
import type { PrintZipPhotoItem } from "../utils/print-zip.util";

export function batchStatusFor(
  row: { expiresAt: Date; revokedAt: Date | null },
  now: Date = new Date(),
): PrintBatchStatus {
  if (row.revokedAt) return "revoked";
  if (row.expiresAt.getTime() <= now.getTime()) return "expired";
  return "active";
}

const jobColumns = {
  orderId: orders.id,
  customerEmail: profiles.email,
  customerName: profiles.fullName,
  paidAt: orders.paidAt,
  printStatus: orders.printStatus,
  printDeliveredAt: orders.printDeliveredAt,
  printCount: sql<number>`count(*)::int`,
  institution: sql<string>`min(${events.institution})`,
  eventName: sql<string>`min(${events.name})`,
  eventIds: sql<string[]>`array_agg(distinct ${events.id}::text)`,
  eventNames: sql<string[]>`array_agg(distinct ${events.name} order by ${events.name})`,
  institutions: sql<string[]>`array_agg(distinct ${events.institution} order by ${events.institution})`,
};

function toJob(
  row: {
    orderId: string;
    customerEmail: string;
    customerName: string | null;
    paidAt: Date | null;
    printStatus: "pending" | "delivered" | null;
    printDeliveredAt: Date | null;
    printCount: number;
    institution: string;
    eventName: string;
    eventIds: string[] | null;
    eventNames: string[] | null;
    institutions: string[] | null;
  },
  activeBatch: PrintJob["activeBatch"] = null,
): PrintJob {
  return {
    orderId: row.orderId,
    customerEmail: row.customerEmail,
    customerName: row.customerName,
    institution: row.institution,
    eventName: row.eventName,
    eventIds: row.eventIds ?? [],
    eventNames: row.eventNames ?? [],
    institutions: row.institutions ?? [],
    printCount: row.printCount,
    paidAt: row.paidAt,
    printStatus: row.printStatus ?? "pending",
    printDeliveredAt: row.printDeliveredAt,
    activeBatch,
  };
}

/**
 * Paid orders that include prints. Only `format = 'print'` items contribute
 * to the counts, events, and institutions so mixed orders are never mislabeled.
 */
export async function listPrintJobs(): Promise<PrintJob[]> {
  const rows = await db
    .select(jobColumns)
    .from(orders)
    .innerJoin(profiles, eq(profiles.id, orders.profileId))
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, orders.id), eq(orderItems.format, "print")),
    )
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .innerJoin(events, eq(events.id, photos.eventId))
    .where(and(eq(orders.status, "paid"), sql`${orders.printStatus} is not null`))
    .groupBy(orders.id, profiles.email, profiles.fullName)
    .orderBy(
      sql`case when ${orders.printStatus} = 'pending' then 0 else 1 end`,
      asc(orders.paidAt),
      desc(orders.printDeliveredAt),
    );

  if (rows.length === 0) return [];

  const orderIds = rows.map((row) => row.orderId);
  const now = new Date();
  const batchRows = await db
    .select({
      orderId: printBatchOrders.orderId,
      batchId: printBatches.id,
      token: printBatches.token,
      title: printBatches.title,
      createdAt: printBatches.createdAt,
      expiresAt: printBatches.expiresAt,
      revokedAt: printBatches.revokedAt,
      downloadCount: printBatches.downloadCount,
    })
    .from(printBatchOrders)
    .innerJoin(printBatches, eq(printBatches.id, printBatchOrders.batchId))
    .where(inArray(printBatchOrders.orderId, orderIds))
    .orderBy(desc(printBatches.createdAt));

  const activeByOrder = new Map<string, PrintJob["activeBatch"]>();
  for (const b of batchRows) {
    if (activeByOrder.has(b.orderId)) continue;
    if (batchStatusFor(b, now) !== "active") continue;
    activeByOrder.set(b.orderId, {
      id: b.batchId,
      token: b.token,
      title: b.title,
      createdAt: b.createdAt,
      downloadCount: b.downloadCount,
    });
  }

  return rows.map((row) => toJob(row, activeByOrder.get(row.orderId) ?? null));
}

/** For the sidebar badge. */
export async function countPendingPrints(): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(orders)
    .where(and(eq(orders.status, "paid"), eq(orders.printStatus, "pending")));
  return row?.total ?? 0;
}

/**
 * Full print breakdown for one paid order: only `format = 'print'` photos
 * (no `originalKey` selected), plus digital count and linked batches.
 */
export async function getPrintOrderDetail(orderId: string): Promise<PrintOrderDetail | null> {
  const [order] = await db
    .select({
      orderId: orders.id,
      customerId: profiles.id,
      customerEmail: profiles.email,
      customerName: profiles.fullName,
      paidAt: orders.paidAt,
      printStatus: orders.printStatus,
      printDeliveredAt: orders.printDeliveredAt,
    })
    .from(orders)
    .innerJoin(profiles, eq(profiles.id, orders.profileId))
    .where(and(eq(orders.id, orderId), eq(orders.status, "paid"), sql`${orders.printStatus} is not null`))
    .limit(1);

  if (!order) return null;

  const [itemRows, batchRows] = await Promise.all([
    db
      .select({
        photoId: photos.id,
        filename: photos.originalFilename,
        width: photos.width,
        height: photos.height,
        eventId: events.id,
        eventName: events.name,
        institution: events.institution,
        format: orderItems.format,
      })
      .from(orderItems)
      .innerJoin(photos, eq(photos.id, orderItems.photoId))
      .innerJoin(events, eq(events.id, photos.eventId))
      .where(eq(orderItems.orderId, order.orderId))
      .orderBy(asc(events.institution), asc(events.name), asc(photos.originalFilename)),
    db
      .select({
        id: printBatches.id,
        token: printBatches.token,
        title: printBatches.title,
        note: printBatches.note,
        recipientEmail: printBatches.recipientEmail,
        emailedAt: printBatches.emailedAt,
        expiresAt: printBatches.expiresAt,
        revokedAt: printBatches.revokedAt,
        downloadCount: printBatches.downloadCount,
        lastAccessedAt: printBatches.lastAccessedAt,
        createdAt: printBatches.createdAt,
      })
      .from(printBatchOrders)
      .innerJoin(printBatches, eq(printBatches.id, printBatchOrders.batchId))
      .where(eq(printBatchOrders.orderId, order.orderId))
      .orderBy(desc(printBatches.createdAt)),
  ]);

  const printPhotos: PrintOrderPhoto[] = [];
  let digitalCount = 0;
  const institutionSet = new Set<string>();
  const eventSet = new Set<string>();

  for (const item of itemRows) {
    if (item.format !== "print") {
      digitalCount += 1;
      continue;
    }
    institutionSet.add(item.institution);
    eventSet.add(item.eventName);
    printPhotos.push({
      photoId: item.photoId,
      filename: item.filename,
      width: item.width,
      height: item.height,
      eventId: item.eventId,
      eventName: item.eventName,
      institution: item.institution,
    });
  }

  const now = new Date();
  const batches: PrintBatchSummary[] = batchRows.map((row) => ({
    ...row,
    status: batchStatusFor(row, now),
    orderCount: 1,
    photoCount: printPhotos.length,
    institutions: [...institutionSet],
  }));

  return {
    orderId: order.orderId,
    customerId: order.customerId,
    customerEmail: order.customerEmail,
    customerName: order.customerName,
    paidAt: order.paidAt,
    printStatus: order.printStatus ?? "pending",
    printDeliveredAt: order.printDeliveredAt,
    digitalCount,
    institutions: [...institutionSet],
    eventNames: [...eventSet],
    photos: printPhotos,
    batches,
  };
}

/** Server-only key lookup for admin single-photo original download. */
export async function getOrderPrintPhotoKey(
  orderId: string,
  photoId: string,
): Promise<{ originalKey: string; originalFilename: string } | null> {
  const [row] = await db
    .select({
      originalKey: photos.originalKey,
      originalFilename: photos.originalFilename,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .where(
      and(
        eq(orders.id, orderId),
        eq(orders.status, "paid"),
        eq(orderItems.format, "print"),
        eq(photos.id, photoId),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Server-only key list for streaming an order's printed photos as a ZIP. */
export async function listOrderPrintPhotoKeys(orderId: string): Promise<PrintZipPhotoItem[]> {
  return db
    .select({
      orderId: orders.id,
      customerName: profiles.fullName,
      customerEmail: profiles.email,
      institution: events.institution,
      eventName: events.name,
      originalKey: photos.originalKey,
      originalFilename: photos.originalFilename,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(profiles, eq(profiles.id, orders.profileId))
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .innerJoin(events, eq(events.id, photos.eventId))
    .where(
      and(eq(orders.id, orderId), eq(orders.status, "paid"), eq(orderItems.format, "print")),
    )
    .orderBy(asc(events.institution), asc(events.name), asc(photos.originalFilename));
}

/**
 * Records the hand-off to the institution. Only a paid order with pending
 * prints can be marked, and only once; the timestamp starts the
 * responsibility window shown to the customer.
 */
export async function markPrintsDelivered(orderId: string): Promise<MarkDeliveredResult> {
  const updated = await db
    .update(orders)
    .set({ printStatus: "delivered", printDeliveredAt: new Date() })
    .where(
      and(eq(orders.id, orderId), eq(orders.status, "paid"), eq(orders.printStatus, "pending")),
    )
    .returning({ id: orders.id });
  if (updated.length === 0) {
    const [exists] = await db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    return { ok: false, reason: exists ? "wrong_status" : "not_found" };
  }

  const [row] = await db
    .select(jobColumns)
    .from(orders)
    .innerJoin(profiles, eq(profiles.id, orders.profileId))
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, orders.id), eq(orderItems.format, "print")),
    )
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .innerJoin(events, eq(events.id, photos.eventId))
    .where(eq(orders.id, orderId))
    .groupBy(orders.id, profiles.email, profiles.fullName)
    .limit(1);
  return { ok: true, job: toJob(row) };
}
