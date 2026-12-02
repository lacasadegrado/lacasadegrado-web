"use client";

import { Eye } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { Checkbox } from "@/common/components/ui/checkbox";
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
import { BUSINESS } from "@/common/lib/config/business.config";
import { formatDateTime } from "@/common/lib/utils/date.util";

import { ADMIN_PATHS } from "../../lib/constants/admin.constants";
import type { PrintJob, PrintShopContact } from "../../lib/types/print.types";
import { CreatePrintBatchDialog } from "./create-print-batch-dialog";
import { MarkDeliveredButton } from "./mark-delivered-button";

function daysSince(date: Date | null): number | null {
  if (!date) return null;
  return Math.floor((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000));
}

type PendingPrintsPanelProps = {
  jobs: PrintJob[];
  contact: PrintShopContact;
};

export function PendingPrintsPanel({ jobs, contact }: PendingPrintsPanelProps) {
  const [eventFilter, setEventFilter] = useState<string>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const eventOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const job of jobs) {
      job.eventIds.forEach((id, idx) => {
        if (!map.has(id)) map.set(id, job.eventNames[idx] ?? job.eventName);
      });
    }
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [jobs]);

  const visibleJobs = useMemo(
    () =>
      eventFilter === "all"
        ? jobs
        : jobs.filter((job) => job.eventIds.includes(eventFilter)),
    [jobs, eventFilter],
  );

  const visibleIdSet = useMemo(() => new Set(visibleJobs.map((j) => j.orderId)), [visibleJobs]);
  const effectiveSelectedIds = useMemo(
    () => selectedIds.filter((id) => visibleIdSet.has(id)),
    [selectedIds, visibleIdSet],
  );
  const selectedSet = useMemo(() => new Set(effectiveSelectedIds), [effectiveSelectedIds]);

  const selectedPhotoCount = useMemo(
    () =>
      visibleJobs
        .filter((job) => selectedSet.has(job.orderId))
        .reduce((sum, job) => sum + job.printCount, 0),
    [visibleJobs, selectedSet],
  );

  const allVisibleSelected =
    visibleJobs.length > 0 && visibleJobs.every((job) => selectedSet.has(job.orderId));

  function toggleAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIdSet.has(id)));
    } else {
      setSelectedIds((prev) => [
        ...new Set([...prev, ...visibleJobs.map((job) => job.orderId)]),
      ]);
    }
  }

  function selectUnsent() {
    setSelectedIds(
      visibleJobs.filter((job) => !job.activeBatch).map((job) => job.orderId),
    );
  }

  function toggleOne(orderId: string) {
    setSelectedIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId],
    );
  }

  const todayLabel = new Intl.DateTimeFormat("es-VE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Caracas",
  }).format(new Date());

  const defaultBatchTitle =
    eventFilter !== "all"
      ? `${eventOptions.find((e) => e.id === eventFilter)?.name ?? "Lote"} · ${todayLabel}`
      : `Lote ${todayLabel}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {eventOptions.length > 1 ? (
            <div className="flex items-center gap-2">
              <Label htmlFor="pending-event-filter" className="text-sm text-muted-foreground">
                Evento:
              </Label>
              <NativeSelect
                id="pending-event-filter"
                size="sm"
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
              >
                <NativeSelectOption value="all">Todos ({jobs.length})</NativeSelectOption>
                {eventOptions.map((ev) => (
                  <NativeSelectOption key={ev.id} value={ev.id}>
                    {ev.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          ) : null}

          <Button type="button" variant="outline" size="sm" onClick={selectUnsent}>
            Seleccionar por enviar
          </Button>

          {effectiveSelectedIds.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds([])}
            >
              Limpiar selección
            </Button>
          ) : null}
        </div>

        <CreatePrintBatchDialog
          orderIds={effectiveSelectedIds}
          photoCount={selectedPhotoCount}
          defaultTitle={defaultBatchTitle}
          contact={contact}
          disabled={effectiveSelectedIds.length === 0}
          triggerLabel={
            effectiveSelectedIds.length > 0
              ? `Enviar a imprenta (${effectiveSelectedIds.length} · ${selectedPhotoCount} fotos)`
              : "Enviar selección a imprenta"
          }
          onCreated={() => setSelectedIds([])}
        />
      </div>

      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  checked={allVisibleSelected}
                  onCheckedChange={toggleAllVisible}
                  aria-label="Seleccionar todos los pedidos visibles"
                />
              </TableHead>
              <TableHead>Pedido</TableHead>
              <TableHead>Persona</TableHead>
              <TableHead>Institución</TableHead>
              <TableHead className="text-right">Impresas</TableHead>
              <TableHead>Imprenta</TableHead>
              <TableHead>Pagado</TableHead>
              <TableHead>Espera</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleJobs.map((job) => {
              const waited = daysSince(job.paidAt);
              const late = waited !== null && waited > BUSINESS.print.deliveryDays;
              const checked = selectedSet.has(job.orderId);
              const shortId = job.orderId.slice(0, 8).toUpperCase();

              return (
                <TableRow key={job.orderId} data-state={checked ? "selected" : undefined}>
                  <TableCell>
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggleOne(job.orderId)}
                      aria-label={`Seleccionar pedido ${shortId}`}
                    />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Link
                      href={ADMIN_PATHS.printOrder(job.orderId)}
                      className="font-mono text-xs underline underline-offset-4 hover:text-primary"
                    >
                      {shortId}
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
                  <TableCell className="whitespace-nowrap">
                    {job.activeBatch ? (
                      <Badge variant="default" title={job.activeBatch.title}>
                        En imprenta
                      </Badge>
                    ) : (
                      <Badge variant="outline">Por enviar</Badge>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                    {job.paidAt ? formatDateTime(job.paidAt) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge variant={late ? "default" : "outline"}>
                      {waited === null ? "—" : `${waited} día${waited === 1 ? "" : "s"}`}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Button asChild variant="outline" size="sm">
                        <Link href={ADMIN_PATHS.printOrder(job.orderId)}>
                          <Eye aria-hidden="true" />
                          Ver fotos
                        </Link>
                      </Button>
                      <MarkDeliveredButton
                        orderId={job.orderId}
                        institution={job.institution}
                        printCount={job.printCount}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
