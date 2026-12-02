import type {
  OrderStatus,
  PackagePaymentStatus,
  PaymentMethod,
  PaymentStatus,
  PhotoFormat,
  PrintStatus,
} from "@/common/lib/db/schema";

export type SaleKind = "order" | "package";

/** One unified row in Ventas › list (either a photo order or a package payment). */
export type SaleRow = {
  kind: SaleKind;
  id: string;
  createdAt: Date;
  paidAt: Date | null;
  status: OrderStatus;
  packagePaymentStatus: PackagePaymentStatus | null;
  buyerEmail: string;
  buyerName: string | null;
  method: string | null;
  totalCents: number;
  /** EUR to VES rate snapshotted at checkout or review. */
  eurToVes: number | null;
  itemCount: number;
  printCount: number;
  packageName: string | null;
  installmentsCovered: number | null;
  planInstallments: number | null;
  /** Event names, in alphabetical order. */
  eventNames: string[];
};

export type SalesTotals = {
  count: number;
  totalCents: number;
  photos: number;
  prints: number;
  ordersCount: number;
  packagesCount: number;
  packageInstallments: number;
};

export type SaleItem = {
  photoId: string;
  filename: string;
  width: number;
  height: number;
  eventName: string;
  format: PhotoFormat;
  unitPriceCents: number;
  /** Download URLs issued for this photo to the buyer, and the latest one. */
  downloads: number;
  lastDownloadAt: Date | null;
};

export type SalePayment = {
  id: string;
  reference: string;
  payerName: string;
  payerPhone: string | null;
  payerBank: string | null;
  amountCents: number;
  status: PaymentStatus;
  submittedAt: Date;
  verifiedAt: Date | null;
  verifiedByEmail: string | null;
  rejectionReason: string | null;
  hasProof: boolean;
};

export type SaleDetail = {
  orderId: string;
  createdAt: Date;
  paidAt: Date | null;
  status: OrderStatus;
  buyerId: string;
  buyerEmail: string;
  buyerName: string | null;
  method: PaymentMethod;
  totalCents: number;
  eurToVes: number | null;
  printStatus: PrintStatus | null;
  printDeliveredAt: Date | null;
  termsVersion: string | null;
  items: SaleItem[];
  /** Newest first: a rejected payment can be followed by a new one. */
  payments: SalePayment[];
};
