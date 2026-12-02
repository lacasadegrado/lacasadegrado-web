import { Eye } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/common/components/ui/table";
import { BUSINESS } from "@/common/lib/config/business.config";
import { getServerEnv } from "@/common/lib/config/env.config";
import { formatDateTime } from "@/common/lib/utils/date.util";

import { PendingPrintsPanel } from "../components/prints/pending-prints-panel";
import { PrintBatchesSection } from "../components/prints/print-batches-section";
import { PrintShopContactDialog } from "../components/prints/print-shop-contact-dialog";
import { ADMIN_PATHS } from "../lib/constants/admin.constants";
import { listPrintBatches } from "../lib/services/print-batch.service";
import { getPrintShopSettings } from "../lib/services/print-shop.service";
import { listPrintJobs } from "../lib/services/print.service";
import type { PrintJob } from "../lib/types/print.types";

function daysSince(date: Date | null): number | null {
  if (!date) return null;
  return Math.floor((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000));
}

function DeliveredJobsTable({ jobs }: { jobs: PrintJob[] }) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Pedido</TableHead>
            <TableHead>Persona</TableHead>
            <TableHead>Institución</TableHead>
            <TableHead className="text-right">Impresas</TableHead>
            <TableHead>Entregado</TableHead>
            <TableHead>Responsabilidad</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {jobs.map((job) => {
            const sinceDelivery = daysSince(job.printDeliveredAt);
            const closed =
              sinceDelivery !== null && sinceDelivery > BUSINESS.print.responsibilityDays;
            return (
              <TableRow key={job.orderId}>
                <TableCell className="whitespace-nowrap">
                  <Link
                    href={ADMIN_PATHS.printOrder(job.orderId)}
                    className="font-mono text-xs underline underline-offset-4 hover:text-primary"
                  >
                    {job.orderId.slice(0, 8).toUpperCase()}
                  </Link>
                </TableCell>
                <TableCell>
                  <p className="text-sm">{job.customerName ?? job.customerEmail}</p>
                  {job.customerName ? (
                    <p className="text-xs text-muted-foreground">{job.customerEmail}</p>
                  ) : null}
                </TableCell>
                <TableCell>
                  <p className="text-sm">{job.institutions.join(", ")}</p>
                  <p className="text-xs text-muted-foreground">{job.eventNames.join(", ")}</p>
                </TableCell>
                <TableCell className="text-right tabular-nums">{job.printCount}</TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                  {job.printDeliveredAt ? formatDateTime(job.printDeliveredAt) : "—"}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <Badge variant={closed ? "outline" : "secondary"}>
                    {closed
                      ? "Cerrada"
                      : `${Math.max(0, BUSINESS.print.responsibilityDays - (sinceDelivery ?? 0))} días`}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button asChild variant="outline" size="sm">
                    <Link href={ADMIN_PATHS.printOrder(job.orderId)}>
                      <Eye aria-hidden="true" />
                      Ver fotos
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export async function AdminPrintsScreen() {
  const [jobs, batches, contact] = await Promise.all([
    listPrintJobs(),
    listPrintBatches(),
    getPrintShopSettings(),
  ]);
  const pending = jobs.filter((job) => job.printStatus === "pending");
  const delivered = jobs.filter((job) => job.printStatus === "delivered");
  const appUrl = getServerEnv().NEXT_PUBLIC_APP_URL;

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Impresiones</h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            Pedidos pagados con fotos impresas. Abre cada pedido para ver o descargar sus fotos, o
            envía un lote directo a la imprenta. Se entregan en la institución en unos{" "}
            {BUSINESS.print.deliveryDays} días; al marcar la entrega, la persona recibe un correo y
            corren {BUSINESS.print.responsibilityDays} días de responsabilidad.
          </p>
        </div>
        <PrintShopContactDialog contact={contact} />
      </div>

      <section aria-labelledby="pending-heading" className="space-y-4">
        <h2 id="pending-heading" className="text-lg font-semibold">
          {pending.length === 0 ? "Nada por entregar" : `${pending.length} por entregar`}
        </h2>
        {pending.length === 0 ? (
          <p className="rounded-md border border-dashed p-6 text-sm text-muted-foreground">
            No hay impresiones pendientes. Aparecen aquí en cuanto apruebas un pago con fotos
            impresas.
          </p>
        ) : (
          <PendingPrintsPanel jobs={pending} contact={contact} />
        )}
      </section>

      <PrintBatchesSection batches={batches} appUrl={appUrl} contact={contact} />

      <section aria-labelledby="delivered-heading" className="space-y-4">
        <h2 id="delivered-heading" className="text-lg font-semibold">
          Entregadas
        </h2>
        {delivered.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no has registrado entregas.</p>
        ) : (
          <DeliveredJobsTable jobs={delivered} />
        )}
      </section>
    </div>
  );
}
