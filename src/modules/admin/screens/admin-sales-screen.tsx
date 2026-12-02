import { Search } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/common/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/common/components/ui/table";
import { formatDateTime } from "@/common/lib/utils/date.util";
import { formatEur, formatVes } from "@/common/lib/utils/money.util";
import { ORDER_STATUS_LABELS } from "@/modules/orders/lib/constants/orders.constants";

import { ADMIN_PATHS } from "../lib/constants/admin.constants";
import {
  PACKAGE_PAYMENT_STATUS_BADGE,
  PACKAGE_PAYMENT_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  SALES_STATUS_FILTERS,
  SALES_TYPE_FILTERS,
  SALE_STATUS_BADGE,
} from "../lib/constants/sale.constants";
import type { SalesSearchParams } from "../lib/schemas/sale.schema";
import { listEvents } from "../lib/services/event.service";
import { SALES_PAGE_SIZE, listSales } from "../lib/services/sale.service";
import type { SaleRow } from "../lib/types/sale.types";

function queryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

function renderTypeBadge(row: SaleRow) {
  if (row.kind === "package") {
    return <Badge variant="secondary">Paquete</Badge>;
  }
  if (row.printCount > 0 && row.printCount === row.itemCount) {
    return <Badge variant="outline">Impresiones</Badge>;
  }
  if (row.printCount > 0) {
    return <Badge variant="outline">Digital + impresa</Badge>;
  }
  return <Badge variant="outline">Fotos digitales</Badge>;
}

function renderStatusBadge(row: SaleRow) {
  if (row.kind === "package" && row.packagePaymentStatus) {
    return (
      <Badge variant={PACKAGE_PAYMENT_STATUS_BADGE[row.packagePaymentStatus]}>
        {PACKAGE_PAYMENT_STATUS_LABELS[row.packagePaymentStatus]}
      </Badge>
    );
  }
  return (
    <Badge variant={SALE_STATUS_BADGE[row.status]}>
      {ORDER_STATUS_LABELS[row.status]}
    </Badge>
  );
}

/**
 * Ventas: unified view of photo orders and package payments, with type,
 * status, event and buyer filters kept in the query string.
 */
export async function AdminSalesScreen({ params }: { params: SalesSearchParams }) {
  const [{ rows, total, totals }, events] = await Promise.all([listSales(params), listEvents()]);
  const pages = Math.max(1, Math.ceil(total / SALES_PAGE_SIZE));
  const filters = {
    type: params.type === "all" ? undefined : params.type,
    status: params.status === "paid" ? undefined : params.status,
    event: params.event,
    q: params.q,
  };
  const statusLabel = SALES_STATUS_FILTERS.find((item) => item.value === params.status)?.label ?? "";
  const hasActiveFilters = Boolean(
    params.q || params.event || params.status !== "paid" || params.type !== "all",
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Ventas</h1>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Paquetes, fotos adicionales digitales e impresiones. Filtra por tipo o abre cualquier
          registro para ver el detalle y los pagos.
        </p>
      </div>

      <form
        role="search"
        action={ADMIN_PATHS.sales}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[11rem_9.5rem_1fr_1fr_auto] lg:items-end"
      >
        <div className="space-y-1.5">
          <Label htmlFor="sales-type">Tipo</Label>
          <NativeSelect id="sales-type" name="type" defaultValue={params.type}>
            {SALES_TYPE_FILTERS.map((item) => (
              <NativeSelectOption key={item.value} value={item.value}>
                {item.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sales-status">Estado</Label>
          <NativeSelect id="sales-status" name="status" defaultValue={params.status}>
            {SALES_STATUS_FILTERS.map((item) => (
              <NativeSelectOption key={item.value} value={item.value}>
                {item.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sales-event">Evento</Label>
          <NativeSelect id="sales-event" name="event" defaultValue={params.event ?? ""}>
            <NativeSelectOption value="">Todos los eventos</NativeSelectOption>
            {events.map((event) => (
              <NativeSelectOption key={event.id} value={event.id}>
                {event.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sales-q">Comprador</Label>
          <Input
            id="sales-q"
            name="q"
            type="search"
            defaultValue={params.q ?? ""}
            maxLength={100}
            placeholder="Correo, nombre, paquete o ref."
          />
        </div>
        <Button type="submit" variant="outline">
          <Search aria-hidden="true" /> Filtrar
        </Button>
      </form>

      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border p-4">
          <dt className="text-sm text-muted-foreground">Ventas · {statusLabel.toLowerCase()}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{totals.count}</dd>
          {params.type === "all" && totals.count > 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {totals.ordersCount} pedido{totals.ordersCount === 1 ? "" : "s"} ·{" "}
              {totals.packagesCount} paquete{totals.packagesCount === 1 ? "" : "s"}
            </p>
          ) : null}
        </div>
        <div className="rounded-lg border p-4">
          <dt className="text-sm text-muted-foreground">Monto</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{formatEur(totals.totalCents)}</dd>
        </div>
        {params.type === "package" ? (
          <div className="rounded-lg border p-4">
            <dt className="text-sm text-muted-foreground">Cuotas</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{totals.packageInstallments}</dd>
          </div>
        ) : (
          <div className="rounded-lg border p-4">
            <dt className="text-sm text-muted-foreground">Fotos</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{totals.photos}</dd>
            {totals.prints > 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {totals.prints} impresa{totals.prints === 1 ? "" : "s"}
              </p>
            ) : null}
          </div>
        )}
      </dl>

      <section aria-labelledby="sales-heading" className="space-y-3">
        <h2 id="sales-heading" className="sr-only">
          Ventas
        </h2>
        {rows.length === 0 ? (
          <p className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
            {hasActiveFilters
              ? "Ninguna venta coincide con esos filtros."
              : "Todavía no hay ventas aprobadas. Aparecerán aquí cuando apruebes un pago."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Comprador</TableHead>
                  <TableHead>Evento</TableHead>
                  <TableHead className="text-right">Detalle</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>
                    <span className="sr-only">Acciones</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={`${row.kind}-${row.id}`}>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {formatDateTime(row.paidAt ?? row.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{renderTypeBadge(row)}</TableCell>
                    <TableCell>
                      <div className="font-medium">
                        {row.buyerName ?? (row.buyerEmail || "Sin correo")}
                      </div>
                      {row.buyerName && row.buyerEmail ? (
                        <div className="text-xs text-muted-foreground">{row.buyerEmail}</div>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-56">
                      <span className="line-clamp-2">{row.eventNames.join(", ") || "—"}</span>
                    </TableCell>
                    <TableCell className="text-right">
                      {row.kind === "package" ? (
                        <div>
                          <div className="text-sm">{row.packageName ?? "Paquete"}</div>
                          {row.installmentsCovered !== null ? (
                            <div className="text-xs text-muted-foreground tabular-nums">
                              {row.planInstallments
                                ? `${row.installmentsCovered} de ${row.planInstallments} cuota${
                                    row.planInstallments === 1 ? "" : "s"
                                  }`
                                : `${row.installmentsCovered} cuota${
                                    row.installmentsCovered === 1 ? "" : "s"
                                  }`}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <div className="tabular-nums">
                          {row.itemCount} foto{row.itemCount === 1 ? "" : "s"}
                          {row.printCount > 0 ? (
                            <div className="text-xs text-muted-foreground">
                              {row.printCount} impresa{row.printCount === 1 ? "" : "s"}
                            </div>
                          ) : null}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      <div className="font-medium">{formatEur(row.totalCents)}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.eurToVes
                          ? formatVes(row.totalCents, row.eurToVes)
                          : row.method
                            ? (PAYMENT_METHOD_LABELS[row.method] ?? row.method)
                            : "—"}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{renderStatusBadge(row)}</TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm">
                        <Link
                          href={
                            row.kind === "package"
                              ? ADMIN_PATHS.packagePayment(row.id)
                              : ADMIN_PATHS.sale(row.id)
                          }
                        >
                          Ver
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {pages > 1 ? (
          <nav aria-label="Páginas" className="flex items-center justify-between gap-3 text-sm">
            <p className="text-muted-foreground">
              Página {params.page} de {pages}
            </p>
            <div className="flex gap-2">
              {params.page > 1 ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`${ADMIN_PATHS.sales}${queryString({ ...filters, page: params.page - 1 })}`}>
                    Anterior
                  </Link>
                </Button>
              ) : null}
              {params.page < pages ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={`${ADMIN_PATHS.sales}${queryString({ ...filters, page: params.page + 1 })}`}>
                    Siguiente
                  </Link>
                </Button>
              ) : null}
            </div>
          </nav>
        ) : null}
      </section>
    </div>
  );
}
