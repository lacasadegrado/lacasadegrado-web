import "server-only";

import { randomBytes } from "node:crypto";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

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

import { PRINT_BATCH_TOKEN_REGEX } from "../schemas/print.schema";
import type {
  PrintBatchSummary,
  PrintOrderPhoto,
  PublicPrintBatchLookup,
  PublicPrintBatchOrder,
} from "../types/print.types";
import type { PrintZipPhotoItem } from "../utils/print-zip.util";
import { batchStatusFor } from "./print.service";

const DAY_MS = 24 * 60 * 60 * 1000;

export type CreatePrintBatchResult =
  | {
      ok: true;
      batch: {
        id: string;
        token: string;
        title: string;
        note: string | null;
        expiresAt: Date;
        orderCount: number;
        photoCount: number;
        institutions: string[];
      };
    }
  | { ok: false; message: string };

/**
 * Groups one or more paid print orders behind a 256-bit random token.
 * Rejects any order that is not `paid` or has no `format = 'print'` items.
 */
export async function createPrintBatch(
  adminId: string,
  input: {
    orderIds: string[];
    title: string;
    note: string | null;
    expiresInDays: number;
    recipientEmail: string | null;
  },
): Promise<CreatePrintBatchResult> {
  const validRows = await db
    .select({
      orderId: orders.id,
      photoCount: sql<number>`count(*)::int`,
      institution: events.institution,
    })
    .from(orders)
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, orders.id), eq(orderItems.format, "print")),
    )
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .innerJoin(events, eq(events.id, photos.eventId))
    .where(and(inArray(orders.id, input.orderIds), eq(orders.status, "paid")))
    .groupBy(orders.id, events.institution);

  const validOrderIds = new Set(validRows.map((row) => row.orderId));
  if (validOrderIds.size !== input.orderIds.length) {
    return {
      ok: false,
      message: "Uno o más pedidos no están pagados o no tienen fotos impresas.",
    };
  }

  const photoCount = validRows.reduce((sum, row) => sum + row.photoCount, 0);
  const institutions = [...new Set(validRows.map((row) => row.institution))].sort();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + input.expiresInDays * DAY_MS);

  const batchId = await db.transaction(async (tx) => {
    const [batch] = await tx
      .insert(printBatches)
      .values({
        token,
        title: input.title,
        note: input.note,
        recipientEmail: input.recipientEmail,
        expiresAt,
        createdBy: adminId,
      })
      .returning({ id: printBatches.id });

    await tx.insert(printBatchOrders).values(
      input.orderIds.map((orderId) => ({
        batchId: batch.id,
        orderId,
      })),
    );

    return batch.id;
  });

  return {
    ok: true,
    batch: {
      id: batchId,
      token,
      title: input.title,
      note: input.note,
      expiresAt,
      orderCount: input.orderIds.length,
      photoCount,
      institutions,
    },
  };
}

export async function listPrintBatches(limit = 25): Promise<PrintBatchSummary[]> {
  const rows = await db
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
    .from(printBatches)
    .orderBy(desc(printBatches.createdAt))
    .limit(limit);

  if (rows.length === 0) return [];

  const batchIds = rows.map((row) => row.id);
  const stats = await db
    .select({
      batchId: printBatchOrders.batchId,
      orderCount: sql<number>`count(distinct ${printBatchOrders.orderId})::int`,
      photoCount: sql<number>`count(${orderItems.id})::int`,
      institutions: sql<string[]>`array_agg(distinct ${events.institution} order by ${events.institution})`,
    })
    .from(printBatchOrders)
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, printBatchOrders.orderId), eq(orderItems.format, "print")),
    )
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .innerJoin(events, eq(events.id, photos.eventId))
    .where(inArray(printBatchOrders.batchId, batchIds))
    .groupBy(printBatchOrders.batchId);

  const statsByBatch = new Map(stats.map((row) => [row.batchId, row]));
  const now = new Date();

  return rows.map((row) => {
    const stat = statsByBatch.get(row.id);
    return {
      ...row,
      status: batchStatusFor(row, now),
      orderCount: stat?.orderCount ?? 0,
      photoCount: stat?.photoCount ?? 0,
      institutions: stat?.institutions ?? [],
    };
  });
}

export async function getBatchForAdminEmail(batchId: string): Promise<PrintBatchSummary | null> {
  const [row] = await db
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
    .from(printBatches)
    .where(eq(printBatches.id, batchId))
    .limit(1);

  if (!row) return null;

  const [stat] = await db
    .select({
      orderCount: sql<number>`count(distinct ${printBatchOrders.orderId})::int`,
      photoCount: sql<number>`count(${orderItems.id})::int`,
      institutions: sql<string[]>`array_agg(distinct ${events.institution} order by ${events.institution})`,
    })
    .from(printBatchOrders)
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, printBatchOrders.orderId), eq(orderItems.format, "print")),
    )
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .innerJoin(events, eq(events.id, photos.eventId))
    .where(eq(printBatchOrders.batchId, row.id));

  return {
    ...row,
    status: batchStatusFor(row),
    orderCount: stat?.orderCount ?? 0,
    photoCount: stat?.photoCount ?? 0,
    institutions: stat?.institutions ?? [],
  };
}

export async function recordBatchEmailed(batchId: string, recipientEmail: string): Promise<void> {
  await db
    .update(printBatches)
    .set({ recipientEmail, emailedAt: new Date() })
    .where(eq(printBatches.id, batchId));
}

export async function revokePrintBatch(batchId: string): Promise<boolean> {
  const updated = await db
    .update(printBatches)
    .set({ revokedAt: new Date() })
    .where(and(eq(printBatches.id, batchId), sql`${printBatches.revokedAt} is null`))
    .returning({ id: printBatches.id });
  return updated.length > 0;
}

export async function extendPrintBatch(batchId: string, extraDays: number): Promise<boolean> {
  const [row] = await db
    .select({ id: printBatches.id, expiresAt: printBatches.expiresAt, revokedAt: printBatches.revokedAt })
    .from(printBatches)
    .where(eq(printBatches.id, batchId))
    .limit(1);
  if (!row || row.revokedAt) return false;

  const base = Math.max(Date.now(), row.expiresAt.getTime());
  await db
    .update(printBatches)
    .set({ expiresAt: new Date(base + extraDays * DAY_MS) })
    .where(eq(printBatches.id, batchId));
  return true;
}

/** Server-only key list for admin ZIP download of a batch. */
export async function listBatchPrintKeysAsAdmin(
  batchId: string,
): Promise<{ title: string; note: string | null; items: PrintZipPhotoItem[] } | null> {
  const [batch] = await db
    .select({ id: printBatches.id, title: printBatches.title, note: printBatches.note })
    .from(printBatches)
    .where(eq(printBatches.id, batchId))
    .limit(1);
  if (!batch) return null;

  const items = await db
    .select({
      orderId: orders.id,
      customerName: profiles.fullName,
      customerEmail: profiles.email,
      institution: events.institution,
      eventName: events.name,
      originalKey: photos.originalKey,
      originalFilename: photos.originalFilename,
    })
    .from(printBatchOrders)
    .innerJoin(orders, eq(orders.id, printBatchOrders.orderId))
    .innerJoin(profiles, eq(profiles.id, orders.profileId))
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, orders.id), eq(orderItems.format, "print")),
    )
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .innerJoin(events, eq(events.id, photos.eventId))
    .where(and(eq(printBatchOrders.batchId, batch.id), eq(orders.status, "paid")))
    .orderBy(
      asc(events.institution),
      asc(profiles.fullName),
      asc(orders.id),
      asc(photos.originalFilename),
    );

  return { title: batch.title, note: batch.note, items };
}

/**
 * Public print-shop lookup by token. Never selects `originalKey` or raw
 * storage paths; exposes customer display name (or email local part) and
 * clean/preview dimensions only.
 */
export async function getPublicPrintBatch(token: string): Promise<PublicPrintBatchLookup> {
  if (!PRINT_BATCH_TOKEN_REGEX.test(token)) return { status: "not_found" };

  const [batch] = await db
    .select({
      id: printBatches.id,
      token: printBatches.token,
      title: printBatches.title,
      note: printBatches.note,
      expiresAt: printBatches.expiresAt,
      revokedAt: printBatches.revokedAt,
      createdAt: printBatches.createdAt,
    })
    .from(printBatches)
    .where(eq(printBatches.token, token))
    .limit(1);

  if (!batch) return { status: "not_found" };
  if (batch.revokedAt) return { status: "revoked", title: batch.title };
  if (batch.expiresAt.getTime() <= Date.now()) {
    return { status: "expired", title: batch.title, expiresAt: batch.expiresAt };
  }

  const rows = await db
    .select({
      orderId: orders.id,
      customerName: profiles.fullName,
      customerEmail: profiles.email,
      photoId: photos.id,
      filename: photos.originalFilename,
      width: photos.width,
      height: photos.height,
      eventId: events.id,
      eventName: events.name,
      institution: events.institution,
    })
    .from(printBatchOrders)
    .innerJoin(orders, eq(orders.id, printBatchOrders.orderId))
    .innerJoin(profiles, eq(profiles.id, orders.profileId))
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, orders.id), eq(orderItems.format, "print")),
    )
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .innerJoin(events, eq(events.id, photos.eventId))
    .where(and(eq(printBatchOrders.batchId, batch.id), eq(orders.status, "paid")))
    .orderBy(
      asc(events.institution),
      asc(profiles.fullName),
      asc(orders.id),
      asc(photos.originalFilename),
    );

  // Record access without blocking page load if update fails.
  void db
    .update(printBatches)
    .set({ lastAccessedAt: new Date() })
    .where(eq(printBatches.id, batch.id))
    .catch(() => {});

  const byOrder = new Map<
    string,
    {
      orderId: string;
      customerLabel: string;
      institutions: Set<string>;
      eventNames: Set<string>;
      photos: PrintOrderPhoto[];
    }
  >();

  for (const row of rows) {
    let group = byOrder.get(row.orderId);
    if (!group) {
      group = {
        orderId: row.orderId,
        customerLabel: row.customerName?.trim() || row.customerEmail.split("@")[0] || "Cliente",
        institutions: new Set(),
        eventNames: new Set(),
        photos: [],
      };
      byOrder.set(row.orderId, group);
    }
    group.institutions.add(row.institution);
    group.eventNames.add(row.eventName);
    group.photos.push({
      photoId: row.photoId,
      filename: row.filename,
      width: row.width,
      height: row.height,
      eventId: row.eventId,
      eventName: row.eventName,
      institution: row.institution,
    });
  }

  const ordersList: PublicPrintBatchOrder[] = [...byOrder.values()].map((group) => ({
    orderId: group.orderId,
    shortId: group.orderId.slice(0, 8).toUpperCase(),
    customerLabel: group.customerLabel,
    institutions: [...group.institutions],
    eventNames: [...group.eventNames],
    photos: group.photos,
  }));

  return {
    status: "active",
    batch: {
      id: batch.id,
      token: batch.token,
      title: batch.title,
      note: batch.note,
      expiresAt: batch.expiresAt,
      createdAt: batch.createdAt,
      totalPhotos: rows.length,
      orders: ordersList,
    },
  };
}

/** Server-only key lookup for a single photo inside an active public batch. */
export async function getPublicBatchPhotoKeys(
  token: string,
  photoId: string,
): Promise<{
  batchId: string;
  cleanKey: string | null;
  originalKey: string;
  originalFilename: string;
} | null> {
  if (!PRINT_BATCH_TOKEN_REGEX.test(token)) return null;

  const [row] = await db
    .select({
      batchId: printBatches.id,
      expiresAt: printBatches.expiresAt,
      revokedAt: printBatches.revokedAt,
      cleanKey: photos.cleanKey,
      originalKey: photos.originalKey,
      originalFilename: photos.originalFilename,
    })
    .from(printBatches)
    .innerJoin(printBatchOrders, eq(printBatchOrders.batchId, printBatches.id))
    .innerJoin(orders, eq(orders.id, printBatchOrders.orderId))
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, orders.id), eq(orderItems.format, "print")),
    )
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .where(
      and(eq(printBatches.token, token), eq(orders.status, "paid"), eq(photos.id, photoId)),
    )
    .limit(1);

  if (!row || row.revokedAt || row.expiresAt.getTime() <= Date.now()) return null;
  return {
    batchId: row.batchId,
    cleanKey: row.cleanKey,
    originalKey: row.originalKey,
    originalFilename: row.originalFilename,
  };
}

/** Server-only key list for public batch ZIP (whole batch or one order inside it). */
export async function listPublicBatchPrintKeys(
  token: string,
  orderId?: string,
): Promise<{ title: string; note: string | null; items: PrintZipPhotoItem[] } | null> {
  if (!PRINT_BATCH_TOKEN_REGEX.test(token)) return null;

  const [batch] = await db
    .select({
      id: printBatches.id,
      title: printBatches.title,
      note: printBatches.note,
      expiresAt: printBatches.expiresAt,
      revokedAt: printBatches.revokedAt,
    })
    .from(printBatches)
    .where(eq(printBatches.token, token))
    .limit(1);

  if (!batch || batch.revokedAt || batch.expiresAt.getTime() <= Date.now()) return null;

  const items = await db
    .select({
      orderId: orders.id,
      customerName: profiles.fullName,
      customerEmail: profiles.email,
      institution: events.institution,
      eventName: events.name,
      originalKey: photos.originalKey,
      originalFilename: photos.originalFilename,
    })
    .from(printBatchOrders)
    .innerJoin(orders, eq(orders.id, printBatchOrders.orderId))
    .innerJoin(profiles, eq(profiles.id, orders.profileId))
    .innerJoin(
      orderItems,
      and(eq(orderItems.orderId, orders.id), eq(orderItems.format, "print")),
    )
    .innerJoin(photos, eq(photos.id, orderItems.photoId))
    .innerJoin(events, eq(events.id, photos.eventId))
    .where(
      and(
        eq(printBatchOrders.batchId, batch.id),
        eq(orders.status, "paid"),
        orderId ? eq(orders.id, orderId) : undefined,
      ),
    )
    .orderBy(
      asc(events.institution),
      asc(profiles.fullName),
      asc(orders.id),
      asc(photos.originalFilename),
    );

  if (items.length === 0) return null;

  await db
    .update(printBatches)
    .set({
      downloadCount: sql`${printBatches.downloadCount} + 1`,
      lastAccessedAt: new Date(),
    })
    .where(eq(printBatches.id, batch.id));

  return { title: batch.title, note: batch.note, items };
}

export async function recordPublicBatchPhotoDownload(batchId: string): Promise<void> {
  await db
    .update(printBatches)
    .set({
      downloadCount: sql`${printBatches.downloadCount} + 1`,
      lastAccessedAt: new Date(),
    })
    .where(eq(printBatches.id, batchId));
}
