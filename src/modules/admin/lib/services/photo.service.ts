import "server-only";

import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { db } from "@/common/lib/db";
import { entitlements, orderItems, photoReleases, photoTags, photos } from "@/common/lib/db/schema";
import { deleteObject } from "@/common/lib/storage/storage.service";

import type { AdminPhoto, BulkActionResult, PhotoListFilter } from "../types/admin.types";

/**
 * Admin listing. Selects explicit columns: `original_key` is not among
 * them and must never be (security rule 3).
 */
export async function listPhotosForEvent(
  eventId: string,
  filter: PhotoListFilter = { kind: "all" },
): Promise<AdminPhoto[]> {
  const tagged = sql`exists (select 1 from ${photoTags} where ${photoTags.photoId} = ${photos.id})`;
  const folder =
    filter.kind === "untagged"
      ? sql`not ${tagged}`
      : filter.kind === "person"
        ? sql`exists (select 1 from ${photoTags} where ${photoTags.photoId} = ${photos.id} and ${photoTags.email} = ${filter.email})`
        : undefined;

  const rows = await db
    .select({
      id: photos.id,
      originalFilename: photos.originalFilename,
      width: photos.width,
      height: photos.height,
      priceCents: photos.priceCents,
      printPriceCents: photos.printPriceCents,
      printAvailableUntil: photos.printAvailableUntil,
      releasedAt: photos.releasedAt,
      isPackage: photos.isPackage,
      createdAt: photos.createdAt,
      /** How many people own it; a sold photo cannot be deleted. */
      soldCount: count(entitlements.id),
    })
    .from(photos)
    .leftJoin(entitlements, eq(entitlements.photoId, photos.id))
    .where(and(eq(photos.eventId, eventId), folder))
    .groupBy(photos.id)
    // Untagged photos first (they still need work), then sold, then by filename.
    .orderBy(
      asc(tagged),
      desc(sql`count(${entitlements.id}) > 0`),
      asc(photos.originalFilename),
      asc(photos.createdAt),
    );

  if (rows.length === 0) return [];

  const photoIds = rows.map((row) => row.id);
  const [tags, releases] = await Promise.all([
    db
      .select({ id: photoTags.id, photoId: photoTags.photoId, email: photoTags.email })
      .from(photoTags)
      .where(inArray(photoTags.photoId, photoIds))
      .orderBy(asc(photoTags.email)),
    db
      .select({ photoId: photoReleases.photoId, email: photoReleases.email })
      .from(photoReleases)
      .where(inArray(photoReleases.photoId, photoIds))
      .orderBy(asc(photoReleases.email)),
  ]);

  const tagsByPhoto = new Map<string, AdminPhoto["tags"]>();
  for (const tag of tags) {
    const list = tagsByPhoto.get(tag.photoId) ?? [];
    list.push({ id: tag.id, email: tag.email });
    tagsByPhoto.set(tag.photoId, list);
  }

  const releasesByPhoto = new Map<string, string[]>();
  for (const release of releases) {
    const list = releasesByPhoto.get(release.photoId) ?? [];
    list.push(release.email);
    releasesByPhoto.set(release.photoId, list);
  }

  return rows.map((row) => ({
    ...row,
    tags: tagsByPhoto.get(row.id) ?? [],
    releasedEmails: releasesByPhoto.get(row.id) ?? [],
  }));
}

/** Future orders only: existing order_items keep their snapshot price. */
export async function updatePhotoPrice(
  photoId: string,
  prices: { priceCents: number; printPriceCents: number },
): Promise<boolean> {
  const updated = await db
    .update(photos)
    .set(prices)
    .where(eq(photos.id, photoId))
    .returning({ id: photos.id });
  return updated.length > 0;
}

export type DeletePhotoResult =
  | { ok: true }
  | { ok: false; reason: "not_found" | "has_orders" };

/**
 * Removes the row (tags cascade) and then the three R2 objects. A photo
 * that appears in any order, paid or not, cannot be deleted: the buyer's
 * entitlement and the order history depend on it.
 */
export async function deletePhoto(photoId: string): Promise<DeletePhotoResult> {
  const [photo] = await db
    .select({
      id: photos.id,
      originalKey: photos.originalKey,
      previewKey: photos.previewKey,
      cleanKey: photos.cleanKey,
    })
    .from(photos)
    .where(eq(photos.id, photoId))
    .limit(1);
  if (!photo) return { ok: false, reason: "not_found" };

  const [usage] = await db
    .select({ total: count() })
    .from(orderItems)
    .where(eq(orderItems.photoId, photoId));
  if ((usage?.total ?? 0) > 0) return { ok: false, reason: "has_orders" };

  await db.delete(photos).where(eq(photos.id, photoId));

  const keys = [photo.originalKey, photo.previewKey, photo.cleanKey].filter(
    (key): key is string => Boolean(key),
  );
  const results = await Promise.allSettled(keys.map((key) => deleteObject(key)));
  for (const [index, result] of results.entries()) {
    if (result.status === "rejected") {
      console.error("[admin] orphaned object after photo delete", { key: keys[index] });
    }
  }
  return { ok: true };
}

export async function addTag(photoId: string, email: string): Promise<{ created: boolean }> {
  const inserted = await db
    .insert(photoTags)
    .values({ photoId, email })
    .onConflictDoNothing({ target: [photoTags.photoId, photoTags.email] })
    .returning({ id: photoTags.id });
  return { created: inserted.length > 0 };
}

export async function removeTag(tagId: string): Promise<void> {
  await db.delete(photoTags).where(eq(photoTags.id, tagId));
}

/** Tags every selected photo with every email; existing pairs are skipped. */
export async function bulkTagPhotos(
  photoIds: string[],
  emails: string[],
  invalid: string[],
): Promise<BulkActionResult> {
  const values = photoIds.flatMap((photoId) => emails.map((email) => ({ photoId, email })));
  let affected = 0;
  if (values.length > 0) {
    const inserted = await db
      .insert(photoTags)
      .values(values)
      .onConflictDoNothing({ target: [photoTags.photoId, photoTags.email] })
      .returning({ id: photoTags.id });
    affected = inserted.length;
  }
  return { affected, skipped: values.length - affected, blocked: [], invalid };
}

/** One price for every selected photo. Future orders only. */
export async function bulkUpdatePrice(
  photoIds: string[],
  prices: { priceCents: number; printPriceCents: number },
): Promise<BulkActionResult> {
  const updated = await db
    .update(photos)
    .set(prices)
    .where(inArray(photos.id, photoIds))
    .returning({ id: photos.id });
  return { affected: updated.length, skipped: photoIds.length - updated.length, blocked: [], invalid: [] };
}

/**
 * Deletes each selected photo through the single-photo rule set, so
 * photos that sit in an order are reported as blocked, never removed.
 */
export async function bulkDeletePhotos(photoIds: string[]): Promise<BulkActionResult> {
  const names = await db
    .select({ id: photos.id, originalFilename: photos.originalFilename })
    .from(photos)
    .where(inArray(photos.id, photoIds));
  const nameById = new Map(names.map((row) => [row.id, row.originalFilename]));

  let affected = 0;
  const blocked: string[] = [];
  for (const photoId of photoIds) {
    const result = await deletePhoto(photoId);
    if (result.ok) affected += 1;
    else if (result.reason === "has_orders") blocked.push(nameById.get(photoId) ?? photoId);
  }
  return { affected, skipped: photoIds.length - affected - blocked.length, blocked, invalid: [] };
}

/* ---------------- Releases (package photos) ---------------- */

/** Released for everyone tagged; photos already released keep their date. */
export async function releasePhotosToAll(photoIds: string[]): Promise<BulkActionResult> {
  const updated = await db
    .update(photos)
    .set({ releasedAt: new Date() })
    .where(and(inArray(photos.id, photoIds), isNull(photos.releasedAt)))
    .returning({ id: photos.id });
  return { affected: updated.length, skipped: photoIds.length - updated.length, blocked: [], invalid: [] };
}

export type ReleaseToEmailsResult = BulkActionResult & {
  /** (photo, email) pairs skipped because the email is not tagged on that photo. */
  notTagged: number;
};

/**
 * Released for these people only, on the photos where they are tagged: a
 * release to someone not tagged would never show up in their gallery.
 */
export async function releasePhotosToEmails(
  photoIds: string[],
  emails: string[],
): Promise<ReleaseToEmailsResult> {
  const pairs = await db
    .select({ photoId: photoTags.photoId, email: photoTags.email })
    .from(photoTags)
    .where(and(inArray(photoTags.photoId, photoIds), inArray(photoTags.email, emails)));
  let affected = 0;
  if (pairs.length > 0) {
    const inserted = await db
      .insert(photoReleases)
      .values(pairs)
      .onConflictDoNothing({ target: [photoReleases.photoId, photoReleases.email] })
      .returning({ id: photoReleases.id });
    affected = inserted.length;
  }
  return {
    affected,
    skipped: pairs.length - affected,
    blocked: [],
    invalid: [],
    notTagged: photoIds.length * emails.length - pairs.length,
  };
}

/**
 * "Del paquete" or "Adicional". Package photos free themselves for each
 * tagged person once their payment plan in the event is paid; additional
 * ones stay for sale. Manual releases are untouched.
 */
export async function setPackagePhotos(photoIds: string[], isPackage: boolean): Promise<BulkActionResult> {
  const changed = await db
    .update(photos)
    .set({ isPackage })
    .where(and(inArray(photos.id, photoIds), eq(photos.isPackage, !isPackage)))
    .returning({ id: photos.id });
  return { affected: changed.length, skipped: photoIds.length - changed.length, blocked: [], invalid: [] };
}

/** Back on sale: clears the release for everyone and every per-email one. */
export async function unreleasePhotos(photoIds: string[]): Promise<BulkActionResult> {
  return db.transaction(async (tx) => {
    const cleared = await tx
      .update(photos)
      .set({ releasedAt: null })
      .where(and(inArray(photos.id, photoIds), isNotNull(photos.releasedAt)))
      .returning({ id: photos.id });
    const removed = await tx
      .delete(photoReleases)
      .where(inArray(photoReleases.photoId, photoIds))
      .returning({ photoId: photoReleases.photoId });
    const affected = new Set([...cleared.map((row) => row.id), ...removed.map((row) => row.photoId)]).size;
    return { affected, skipped: photoIds.length - affected, blocked: [], invalid: [] };
  });
}
