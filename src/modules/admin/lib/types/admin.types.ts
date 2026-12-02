export type ActionState =
  | { status: "idle" }
  | { status: "success"; message?: string }
  | { status: "error"; message: string; fieldErrors?: Record<string, string> };

export type AdminEvent = {
  id: string;
  name: string;
  institution: string;
  /** YYYY-MM-DD, or null when the event has no date yet. */
  eventDate: string | null;
  slug: string;
  /** Days after upload each photo can be bought printed; null = unlimited, 0 = digital-only. */
  printWindowDays: number | null;
  isActive: boolean;
  createdAt: Date;
  photoCount: number;
};

export type AdminPhotoTag = {
  id: string;
  email: string;
};

/**
 * What the admin UI sees for a photo. Deliberately has no storage keys:
 * previews are fetched through the gated preview route.
 */
export type AdminPhoto = {
  id: string;
  originalFilename: string;
  width: number;
  height: number;
  /** Digital download, EUR cents. */
  priceCents: number;
  /** Printed copy, EUR cents. */
  printPriceCents: number;
  /** Deadline for print purchases; null = unlimited, epoch = digital-only. */
  printAvailableUntil: Date | null;
  createdAt: Date;
  /** Entitlements granted for this photo (people who bought it). */
  soldCount: number;
  tags: AdminPhotoTag[];
  /** Released for everyone tagged (a package photo); null when for sale. */
  releasedAt: Date | null;
  /** "Del paquete": frees itself when the tagged person's plan is paid. */
  isPackage: boolean;
  /** Emails it is released to individually (`photo_releases`). */
  releasedEmails: string[];
};

/** Outcome of a selection-based bulk action. */
export type BulkActionResult = {
  /** Photos (or tags) actually changed. */
  affected: number;
  /** Rows that already had the value and were left alone. */
  skipped: number;
  /** Filenames that could not be changed (e.g. photos in an order). */
  blocked: string[];
  /** Inputs that did not validate (e.g. malformed emails). */
  invalid: string[];
};

export type BulkActionOutcome =
  | { ok: true; result: BulkActionResult; message: string }
  | { ok: false; message: string };

export type PrepareUploadResponse =
  | { ok: true; photoId: string; uploadUrl: string }
  | { ok: false; error: string };

export type UploadResponse =
  | { ok: true; id: string; filename: string }
  | { ok: false; error: string };

/**
 * A suggested email when tagging photos: already tagged in the event, or
 * collected by one of the event's forms. `name` comes from the form field
 * marked as the person's name, when there is one.
 */
export type EmailSuggestion = { email: string; name: string | null };

/** An event as a folder on the Fotos page. */
export type PhotoEventFolder = AdminEvent & {
  /** First uploaded photo, shown as the folder's cover. */
  coverPhotoId: string | null;
  /** Photos nobody is tagged in yet. */
  untaggedCount: number;
  /** People (tagged emails) with at least one photo. */
  peopleCount: number;
};

/** A person's folder inside an event: every photo tagged with that email. */
export type PersonPhotoFolder = {
  email: string;
  name: string | null;
  photoCount: number;
  coverPhotoId: string;
  /** Photos of this event the person bought. */
  boughtCount: number;
  /** Their package plan in this event, if any. */
  plan: "paid" | "open" | null;
};

/** A person's folder found by the search across all events. */
export type PersonSearchHit = {
  email: string;
  name: string | null;
  eventId: string;
  eventName: string;
  institution: string;
  photoCount: number;
  coverPhotoId: string;
};

/** Which photos of an event a listing takes. */
export type PhotoListFilter = { kind: "all" } | { kind: "untagged" } | { kind: "person"; email: string };
