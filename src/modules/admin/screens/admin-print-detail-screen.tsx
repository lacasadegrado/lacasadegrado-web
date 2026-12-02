import { ArrowLeft, Download, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CopyButton } from "@/common/components/copy-button/copy-button";
import { PhotoLightbox } from "@/common/components/photo-lightbox/photo-lightbox";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { getServerEnv } from "@/common/lib/config/env.config";
import { formatDateLong, formatDateTime } from "@/common/lib/utils/date.util";
import { PURCHASES_PATHS } from "@/modules/purchases/lib/constants/purchases.constants";

import { CreatePrintBatchDialog } from "../components/prints/create-print-batch-dialog";
import { MarkDeliveredButton } from "../components/prints/mark-delivered-button";
import { ADMIN_PATHS } from "../lib/constants/admin.constants";
import { getPrintShopSettings } from "../lib/services/print-shop.service";
import { getPrintOrderDetail } from "../lib/services/print.service";
import { publicPrintBatchPath, publicPrintBatchUrl } from "../lib/utils/print-links.util";

export async function AdminPrintDetailScreen({ orderId }: { orderId: string }) {
  const [detail, contact] = await Promise.all([
    getPrintOrderDetail(orderId),
    getPrintShopSettings(),
  ]);
  if (!detail) notFound();

  const shortId = detail.orderId.slice(0, 8).toUpperCase();
  const appUrl = getServerEnv().NEXT_PUBLIC_APP_URL;
  const activeBatch = detail.batches.find((batch) => batch.status === "active") ?? null;
  const defaultTitle = `Pedido ${shortId} · ${detail.customerName ?? detail.customerEmail}`;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link
          href={ADMIN_PATHS.prints}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-4" /> Impresiones
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold">Pedido {shortId}</h1>
              {detail.printStatus === "delivered" ? (
                <Badge variant="secondary">Entregada</Badge>
              ) : activeBatch ? (
                <Badge variant="default">En imprenta</Badge>
              ) : (
                <Badge variant="outline">Por enviar</Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {detail.customerName ? `${detail.customerName} (${detail.customerEmail})` : detail.customerEmail}
              {detail.paidAt ? ` · pagado el ${formatDateTime(detail.paidAt)}` : ""}
            </p>
            <p className="text-sm text-muted-foreground">
              {detail.institutions.join(", ")} · {detail.eventNames.join(", ")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={ADMIN_PATHS.printOrderZipApi(detail.orderId)}>
                <Download aria-hidden="true" />
                Descargar ZIP ({detail.photos.length})
              </a>
            </Button>
            <CreatePrintBatchDialog
              orderIds={[detail.orderId]}
              photoCount={detail.photos.length}
              defaultTitle={defaultTitle}
              contact={contact}
              triggerVariant={detail.printStatus === "pending" && !activeBatch ? "default" : "outline"}
            />
            {detail.printStatus === "pending" ? (
              <MarkDeliveredButton
                orderId={detail.orderId}
                institution={detail.institutions[0] ?? "la institución"}
                printCount={detail.photos.length}
              />
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
          <Link
            href={ADMIN_PATHS.sale(detail.orderId)}
            className="underline underline-offset-4 hover:text-foreground"
          >
            Ver detalle completo de la venta
          </Link>
          {detail.printDeliveredAt ? (
            <span>Entregada el {formatDateTime(detail.printDeliveredAt)}</span>
          ) : null}
          {detail.digitalCount > 0 ? (
            <span>
              Este pedido también tiene {detail.digitalCount} foto
              {detail.digitalCount === 1 ? "" : "s"} solo digital
              {detail.digitalCount === 1 ? "" : "es"} (no se muestran aquí).
            </span>
          ) : null}
        </div>
      </div>

      <section aria-labelledby="print-photos-heading" className="space-y-4">
        <h2 id="print-photos-heading" className="text-lg font-semibold">
          {detail.photos.length} foto{detail.photos.length === 1 ? "" : "s"} para imprimir
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {detail.photos.map((photo) => {
            const viewSrc = PURCHASES_PATHS.viewApi(photo.photoId);
            return (
              <li key={photo.photoId} className="overflow-hidden rounded-lg border bg-card">
                <div
                  className="relative bg-muted"
                  style={{ aspectRatio: `${photo.width} / ${photo.height}` }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={viewSrc}
                    alt={photo.filename}
                    width={photo.width}
                    height={photo.height}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                  <PhotoLightbox
                    src={viewSrc}
                    alt={photo.filename}
                    width={photo.width}
                    height={photo.height}
                  />
                </div>
                <div className="space-y-2 p-3 text-sm">
                  <p className="truncate font-mono text-xs" title={photo.filename}>
                    {photo.filename}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {photo.institution} · {photo.eventName} · {photo.width}×{photo.height}
                  </p>
                  <Button asChild variant="outline" size="sm" className="w-full">
                    <a href={ADMIN_PATHS.printOrderPhotoApi(detail.orderId, photo.photoId)}>
                      <Download aria-hidden="true" />
                      Descargar original
                    </a>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {detail.batches.length > 0 ? (
        <section aria-labelledby="order-batches-heading" className="space-y-3">
          <h2 id="order-batches-heading" className="text-lg font-semibold">
            Lotes que incluyen este pedido
          </h2>
          <ul className="divide-y rounded-lg border">
            {detail.batches.map((batch) => {
              const url = publicPrintBatchUrl(appUrl, batch.token);
              return (
                <li
                  key={batch.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{batch.title}</span>
                      <Badge
                        variant={
                          batch.status === "active"
                            ? "default"
                            : batch.status === "revoked"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {batch.status === "active"
                          ? "Activo"
                          : batch.status === "revoked"
                            ? "Revocado"
                            : "Vencido"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Creado el {formatDateTime(batch.createdAt)} · vence el{" "}
                      {formatDateLong(batch.expiresAt)} · {batch.downloadCount} descarga
                      {batch.downloadCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  {batch.status === "active" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <CopyButton
                        text={url}
                        label="Copiar enlace"
                        copiedLabel="Copiado"
                        variant="outline"
                        size="sm"
                      />
                      <Button asChild variant="ghost" size="sm">
                        <a
                          href={publicPrintBatchPath(batch.token)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink aria-hidden="true" />
                          Abrir
                        </a>
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
