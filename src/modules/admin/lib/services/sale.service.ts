import "server-only";

import { and, asc, count, desc, eq, inArray, max, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/common/lib/db";
import {
  downloadLogs,
  events,
  orderItems,
  orders,
  payments,
  photos,
  profiles,
  type OrderStatus,
  type PackagePaymentStatus,
} from "@/common/lib/db/schema";

import type { SalesSearchParams } from "../schemas/sale.schema";
import type { SaleDetail, SaleRow, SalesTotals } from "../types/sale.types";
import { likePattern } from "../utils/package-payment.util";

export const SALES_PAGE_SIZE = 25;

type UnifiedSaleRaw = {
  kind: "order" | "package";
  id: string;
  created_at: Date | string;
  paid_at: Date | string | null;
  status: OrderStatus;
  package_payment_status: PackagePaymentStatus | null;
  buyer_email: string;
  buyer_name: string | null;
  method: string | null;
  total_cents: number;
  eur_to_ves: number | null;
  item_count: number;
  print_count: number;
  package_name: string | null;
  installments_covered: number | null;
  plan_installments: number | null;
  event_names: string[] | null;
};

type TotalsRaw = {
  count: number;
  total_cents: number;
  photos: number;
  prints: number;
  orders_count: number;
  packages_count: number;
  package_installments: number;
};

const EMPTY_TOTALS: SalesTotals = {
  count: 0,
  totalCents: 0,
  photos: 0,
  prints: 0,
  ordersCount: 0,
  packagesCount: 0,
  packageInstallments: 0,
};

function buildOrderBranch(params: SalesSearchParams): SQL {
  const conditions: SQL[] = [sql`true`];

  if (params.status !== "all") {
    conditions.push(sql`o.status = ${params.status}::order_status`);
  }
  if (params.type === "digital") {
    conditions.push(
      sql`not exists (select 1 from order_items oi where oi.order_id = o.id and oi.format = 'print')`,
    );
  } else if (params.type === "print") {
    conditions.push(
      sql`exists (select 1 from order_items oi where oi.order_id = o.id and oi.format = 'print')`,
    );
  }
  if (params.event) {
    conditions.push(
      sql`exists (
        select 1 from order_items oi
        join photos p on p.id = oi.photo_id
        where oi.order_id = o.id and p.event_id = ${params.event}::uuid
      )`,
    );
  }
  if (params.q) {
    const pattern = likePattern(params.q);
    conditions.push(sql`(pr.email::text ilike ${pattern} or pr.full_name ilike ${pattern})`);
  }

  return sql`
    select
      'order'::text as kind,
      o.id as id,
      coalesce(o.paid_at, o.created_at) as sort_at,
      o.created_at as created_at,
      o.paid_at as paid_at,
      o.status::text as status,
      null::text as package_payment_status,
      pr.email::text as buyer_email,
      pr.full_name as buyer_name,
      o.payment_method::text as method,
      o.total_cents::int as total_cents,
      o.exchange_rate::float8 as eur_to_ves,
      (select count(*) from order_items oi where oi.order_id = o.id)::int as item_count,
      (select count(*) from order_items oi where oi.order_id = o.id and oi.format = 'print')::int as print_count,
      null::text as package_name,
      null::int as installments_covered,
      null::int as plan_installments,
      coalesce((
        select array_agg(distinct e.name order by e.name)
        from order_items oi
        join photos p on p.id = oi.photo_id
        join events e on e.id = p.event_id
        where oi.order_id = o.id
      ), array[]::text[]) as event_names
    from orders o
    join profiles pr on pr.id = o.profile_id
    where ${sql.join(conditions, sql` and `)}
  `;
}

function buildPackageBranch(params: SalesSearchParams): SQL {
  const conditions: SQL[] = [
    sql`f.kind = 'package_payment'`,
    sql`fs.payment_status is not null`,
  ];

  if (params.status === "paid") {
    conditions.push(sql`fs.payment_status = 'confirmed'`);
  } else if (params.status === "pending_verification") {
    conditions.push(sql`fs.payment_status = 'pending'`);
  } else if (params.status === "rejected") {
    conditions.push(sql`fs.payment_status = 'rejected'`);
  }

  if (params.event) {
    conditions.push(sql`f.event_id = ${params.event}::uuid`);
  }
  if (params.q) {
    const pattern = likePattern(params.q);
    conditions.push(
      sql`(
        fs.email::text ilike ${pattern}
        or pp.person_name ilike ${pattern}
        or fs.package_name ilike ${pattern}
        or fs.reference ilike ${pattern}
      )`,
    );
  }

  return sql`
    select
      'package'::text as kind,
      fs.id as id,
      coalesce(fs.reviewed_at, fs.submitted_at) as sort_at,
      fs.submitted_at as created_at,
      fs.reviewed_at as paid_at,
      case fs.payment_status
        when 'confirmed' then 'paid'
        when 'pending' then 'pending_verification'
        else 'rejected'
      end::text as status,
      fs.payment_status::text as package_payment_status,
      coalesce(fs.email::text, '') as buyer_email,
      pp.person_name as buyer_name,
      fs.payment_method::text as method,
      coalesce(fs.amount_cents, fs.package_price_cents, 0)::int as total_cents,
      fs.eur_to_ves::float8 as eur_to_ves,
      0::int as item_count,
      0::int as print_count,
      fs.package_name as package_name,
      fs.installments_covered::int as installments_covered,
      pp.installments::int as plan_installments,
      array[e.name]::text[] as event_names
    from form_submissions fs
    join forms f on f.id = fs.form_id
    join events e on e.id = f.event_id
    left join package_plans pp on pp.id = fs.plan_id
    where ${sql.join(conditions, sql` and `)}
  `;
}

/**
 * Unified Ventas listing combining photo orders (`orders`) and package
 * payments (`form_submissions` with `payment_status`), newest first.
 * Approved by default; totals cover the entire filtered set.
 */
export async function listSales(
  params: SalesSearchParams,
): Promise<{ rows: SaleRow[]; total: number; totals: SalesTotals }> {
  const includeOrders = params.type !== "package";
  const includePackages =
    (params.type === "all" || params.type === "package") &&
    params.status !== "pending_payment" &&
    params.status !== "cancelled";

  if (!includeOrders && !includePackages) {
    return { rows: [], total: 0, totals: EMPTY_TOTALS };
  }

  const branches: SQL[] = [];
  if (includeOrders) branches.push(buildOrderBranch(params));
  if (includePackages) branches.push(buildPackageBranch(params));

  const unionQuery =
    branches.length === 2 ? sql`${branches[0]} union all ${branches[1]}` : branches[0];
  const offset = (params.page - 1) * SALES_PAGE_SIZE;

  const [rawRows, rawTotals] = await Promise.all([
    db.execute(sql`
      with sales as (${unionQuery})
      select
        kind, id, created_at, paid_at, status, package_payment_status,
        buyer_email, buyer_name, method, total_cents, eur_to_ves,
        item_count, print_count, package_name, installments_covered,
        plan_installments, event_names
      from sales
      order by sort_at desc, id desc
      limit ${SALES_PAGE_SIZE}
      offset ${offset}
    `) as unknown as Promise<UnifiedSaleRaw[]>,
    db.execute(sql`
      with sales as (${unionQuery})
      select
        count(*)::int as count,
        coalesce(sum(total_cents), 0)::int as total_cents,
        coalesce(sum(item_count), 0)::int as photos,
        coalesce(sum(print_count), 0)::int as prints,
        count(*) filter (where kind = 'order')::int as orders_count,
        count(*) filter (where kind = 'package')::int as packages_count,
        coalesce(sum(installments_covered) filter (where kind = 'package'), 0)::int as package_installments
      from sales
    `) as unknown as Promise<TotalsRaw[]>,
  ]);

  const totalsRow = rawTotals[0];
  const total = Number(totalsRow?.count ?? 0);

  return {
    rows: rawRows.map((row) => ({
      kind: row.kind,
      id: row.id,
      createdAt: new Date(row.created_at),
      paidAt: row.paid_at ? new Date(row.paid_at) : null,
      status: row.status,
      packagePaymentStatus: row.package_payment_status,
      buyerEmail: row.buyer_email,
      buyerName: row.buyer_name,
      method: row.method,
      totalCents: Number(row.total_cents),
      eurToVes: row.eur_to_ves !== null ? Number(row.eur_to_ves) : null,
      itemCount: Number(row.item_count),
      printCount: Number(row.print_count),
      packageName: row.package_name,
      installmentsCovered:
        row.installments_covered !== null ? Number(row.installments_covered) : null,
      planInstallments:
        row.plan_installments !== null ? Number(row.plan_installments) : null,
      eventNames: Array.isArray(row.event_names) ? row.event_names : [],
    })),
    total,
    totals: {
      count: total,
      totalCents: Number(totalsRow?.total_cents ?? 0),
      photos: Number(totalsRow?.photos ?? 0),
      prints: Number(totalsRow?.prints ?? 0),
      ordersCount: Number(totalsRow?.orders_count ?? 0),
      packagesCount: Number(totalsRow?.packages_count ?? 0),
      packageInstallments: Number(totalsRow?.package_installments ?? 0),
    },
  };
}

/**
 * One order with the photos bought (format and price as charged), how
 * often each was downloaded, and every payment report. Proof keys stay on
 * the server: the page only learns whether a proof exists.
 */
export async function getSale(orderId: string): Promise<SaleDetail | null> {
  const [order] = await db
    .select({
      orderId: orders.id,
      createdAt: orders.createdAt,
      paidAt: orders.paidAt,
      status: orders.status,
      buyerId: profiles.id,
      buyerEmail: profiles.email,
      buyerName: profiles.fullName,
      method: orders.paymentMethod,
      totalCents: orders.totalCents,
      exchangeRate: orders.exchangeRate,
      printStatus: orders.printStatus,
      printDeliveredAt: orders.printDeliveredAt,
      termsVersion: orders.termsVersion,
    })
    .from(orders)
    .innerJoin(profiles, eq(profiles.id, orders.profileId))
    .where(eq(orders.id, orderId))
    .limit(1);
  if (!order) return null;

  const verifier = alias(profiles, "verifier");
  const [items, paymentRows] = await Promise.all([
    db
      .select({
        photoId: photos.id,
        filename: photos.originalFilename,
        width: photos.width,
        height: photos.height,
        eventName: events.name,
        format: orderItems.format,
        unitPriceCents: orderItems.unitPriceCents,
      })
      .from(orderItems)
      .innerJoin(photos, eq(photos.id, orderItems.photoId))
      .innerJoin(events, eq(events.id, photos.eventId))
      .where(eq(orderItems.orderId, order.orderId))
      .orderBy(asc(events.name), asc(photos.originalFilename)),
    db
      .select({
        id: payments.id,
        reference: payments.reference,
        payerName: payments.payerName,
        payerPhone: payments.payerPhone,
        payerBank: payments.payerBank,
        amountCents: payments.amountCents,
        status: payments.status,
        submittedAt: payments.submittedAt,
        verifiedAt: payments.verifiedAt,
        verifiedByEmail: verifier.email,
        rejectionReason: payments.rejectionReason,
        proofKey: payments.proofKey,
      })
      .from(payments)
      .leftJoin(verifier, eq(verifier.id, payments.verifiedBy))
      .where(eq(payments.orderId, order.orderId))
      .orderBy(desc(payments.submittedAt)),
  ]);

  const downloads =
    items.length === 0
      ? []
      : await db
          .select({ photoId: downloadLogs.photoId, total: count(), last: max(downloadLogs.downloadedAt) })
          .from(downloadLogs)
          .where(
            and(
              eq(downloadLogs.profileId, order.buyerId),
              inArray(
                downloadLogs.photoId,
                items.map((item) => item.photoId),
              ),
            ),
          )
          .groupBy(downloadLogs.photoId);
  const downloadsByPhoto = new Map(downloads.map((row) => [row.photoId, row]));

  const { exchangeRate, ...rest } = order;
  return {
    ...rest,
    eurToVes: exchangeRate ? Number(exchangeRate) : null,
    items: items.map((item) => ({
      ...item,
      downloads: downloadsByPhoto.get(item.photoId)?.total ?? 0,
      lastDownloadAt: downloadsByPhoto.get(item.photoId)?.last ?? null,
    })),
    payments: paymentRows.map(({ proofKey, ...payment }) => ({ ...payment, hasProof: Boolean(proofKey) })),
  };
}
