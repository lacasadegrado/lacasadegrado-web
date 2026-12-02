/**
 * What the gallery renders. No storage keys of any kind: previews load
 * through the gated route by photo id.
 */
export type GalleryPhoto = {
  id: string;
  width: number;
  height: number;
  /** Digital download price. */
  priceCents: number;
  /** Printed copy price; includes the digital file. */
  printPriceCents: number;
  /** Whether the photo can still be bought as a print. */
  printAvailable: boolean;
  /** ISO deadline for prints (null = unlimited or disabled). */
  printAvailableUntil: string | null;
  /** The viewer already holds an entitlement for this photo. */
  owned: boolean;
  /** Released to the viewer (package photo): theirs without buying it. */
  released: boolean;
  /** A package photo of a plan still being paid: theirs when it is paid, not for sale meanwhile. */
  packagePending: boolean;
};

export type GalleryEvent = {
  id: string;
  name: string;
  institution: string;
  /** YYYY-MM-DD, or null when the event has no date yet. */
  eventDate: string | null;
  photos: GalleryPhoto[];
};

/**
 * How cards behave for this viewer. `buy` is the normal customer flow;
 * the other two are granted by an admin in Personas.
 */
export type GalleryMode = "buy" | "free-view" | "free-download";

/** An unpublished event with photos of the viewer: name and count only. */
export type HiddenGalleryEvent = { name: string; photoCount: number };
