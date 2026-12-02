import type { PrintStatus } from "@/common/lib/db/schema";

export type PrintBatchStatus = "active" | "expired" | "revoked";

export type PrintBatchSummary = {
  id: string;
  token: string;
  title: string;
  note: string | null;
  recipientEmail: string | null;
  emailedAt: Date | null;
  expiresAt: Date;
  revokedAt: Date | null;
  status: PrintBatchStatus;
  downloadCount: number;
  lastAccessedAt: Date | null;
  createdAt: Date;
  orderCount: number;
  photoCount: number;
  institutions: string[];
};

/** A paid order with at least one printed photo, as the Impresiones list shows it. */
export type PrintJob = {
  orderId: string;
  customerEmail: string;
  customerName: string | null;
  /** Primary institution/event of the printed items (first alphabetically). */
  institution: string;
  eventName: string;
  eventIds: string[];
  eventNames: string[];
  institutions: string[];
  printCount: number;
  paidAt: Date | null;
  printStatus: PrintStatus;
  printDeliveredAt: Date | null;
  /** Latest active (non-revoked, non-expired) batch containing this order, if any. */
  activeBatch: {
    id: string;
    token: string;
    title: string;
    createdAt: Date;
    downloadCount: number;
  } | null;
};

export type PrintOrderPhoto = {
  photoId: string;
  filename: string;
  width: number;
  height: number;
  eventId: string;
  eventName: string;
  institution: string;
};

export type PrintOrderDetail = {
  orderId: string;
  customerId: string;
  customerEmail: string;
  customerName: string | null;
  paidAt: Date | null;
  printStatus: PrintStatus;
  printDeliveredAt: Date | null;
  digitalCount: number;
  institutions: string[];
  eventNames: string[];
  photos: PrintOrderPhoto[];
  batches: PrintBatchSummary[];
};

export type PrintShopContact = {
  name: string | null;
  email: string | null;
  whatsapp: string | null;
  defaultNote: string | null;
};

export type PublicPrintBatchOrder = {
  orderId: string;
  shortId: string;
  customerLabel: string;
  institutions: string[];
  eventNames: string[];
  photos: PrintOrderPhoto[];
};

export type PublicPrintBatch = {
  id: string;
  token: string;
  title: string;
  note: string | null;
  expiresAt: Date;
  createdAt: Date;
  totalPhotos: number;
  orders: PublicPrintBatchOrder[];
};

export type PublicPrintBatchLookup =
  | { status: "active"; batch: PublicPrintBatch }
  | { status: "expired"; title: string; expiresAt: Date }
  | { status: "revoked"; title: string }
  | { status: "not_found" };

export type MarkDeliveredResult =
  | { ok: true; job: PrintJob }
  | { ok: false; reason: "not_found" | "wrong_status" };
