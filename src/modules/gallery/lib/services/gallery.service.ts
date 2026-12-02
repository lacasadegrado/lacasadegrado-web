import "server-only";

import { and, asc, desc, eq, sql } from "drizzle-orm";

import { db } from "@/common/lib/db";
import { entitlements, events, photoTags, photos } from "@/common/lib/db/schema";
import { isPrintAvailable, isPrintDisabled } from "@/common/lib/utils/print-window.util";
import type { SessionUser } from "@/modules/auth/lib/types/auth.types";
import { packagePendingForEmail, releasedForEmail } from "@/modules/purchases/lib/utils/photo-release.util";

import type { GalleryEvent, HiddenGalleryEvent } from "../types/gallery.types";

/**
 * Every photo tagged with the viewer's email, in active events, grouped
 * by event (newest event first). Explicit column list: `original_key`
 * and `preview_key` are never selected here.
 */
export async function listGalleryForUser(viewer: SessionUser): Promise<GalleryEvent[]> {
  const rows = await db
    .select({
      eventId: events.id,
      eventName: events.name,
      institution: events.institution,
      eventDate: events.eventDate,
      photoId: photos.id,
      width: photos.width,
      height: photos.height,
      priceCents: photos.priceCents,
      printPriceCents: photos.printPriceCents,
      printAvailableUntil: photos.printAvailableUntil,
      owned: sql<boolean>`${entitlements.id} is not null`,
      released: releasedForEmail(viewer.email),
      packagePending: packagePendingForEmail(viewer.email),
    })
    .from(photoTags)
    .innerJoin(photos, eq(photos.id, photoTags.photoId))
    .innerJoin(events, and(eq(events.id, photos.eventId), eq(events.isActive, true)))
    .leftJoin(
      entitlements,
      and(eq(entitlements.photoId, photos.id), eq(entitlements.profileId, viewer.id)),
    )
    .where(eq(photoTags.email, viewer.email))
    // Newest event first; inside an event, photos already theirs (bought or released) come first.
    .orderBy(
      sql`${events.eventDate} desc nulls last`,
      desc(events.createdAt),
      desc(sql`${entitlements.id} is not null or ${releasedForEmail(viewer.email)}`),
      asc(photos.createdAt),
      asc(photos.id),
    );

  const byEvent = new Map<string, GalleryEvent>();
  for (const row of rows) {
    let event = byEvent.get(row.eventId);
    if (!event) {
      event = {
        id: row.eventId,
        name: row.eventName,
        institution: row.institution,
        eventDate: row.eventDate,
        photos: [],
      };
      byEvent.set(row.eventId, event);
    }
    const printAvailable = isPrintAvailable(row.printAvailableUntil);
    event.photos.push({
      id: row.photoId,
      width: row.width,
      height: row.height,
      priceCents: row.priceCents,
      printPriceCents: row.printPriceCents,
      printAvailable,
      printAvailableUntil:
        row.printAvailableUntil && !isPrintDisabled(row.printAvailableUntil)
          ? row.printAvailableUntil.toISOString()
          : null,
      owned: row.owned,
      released: row.released,
      packagePending: row.packagePending,
    });
  }
  return [...byEvent.values()];
}

/**
 * Events the admin has not published yet where the viewer is tagged, with
 * how many photos: enough to say "almost ready" instead of "no photos".
 * Never the photos themselves.
 */
export async function listHiddenEventsForUser(viewer: SessionUser): Promise<HiddenGalleryEvent[]> {
  return db
    .select({ name: events.name, photoCount: sql<number>`count(distinct ${photos.id})::int` })
    .from(photoTags)
    .innerJoin(photos, eq(photos.id, photoTags.photoId))
    .innerJoin(events, and(eq(events.id, photos.eventId), eq(events.isActive, false)))
    .where(eq(photoTags.email, viewer.email))
    .groupBy(events.id, events.name)
    .orderBy(asc(events.name));
}
