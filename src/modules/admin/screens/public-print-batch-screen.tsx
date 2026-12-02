import { Download, FolderDown } from "lucide-react";
import { notFound } from "next/navigation";

import { PhotoLightbox } from "@/common/components/photo-lightbox/photo-lightbox";
import { SiteFooter } from "@/common/components/site-footer/site-footer";
import { SiteHeader } from "@/common/components/site-header/site-header";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import { formatDateLong, formatDateTime } from "@/common/lib/utils/date.util";

import { getPublicPrintBatch } from "../lib/services/print-batch.service";
import {
  publicPrintBatchPhotoDownloadApi,
  publicPrintBatchPhotoViewApi,
  publicPrintBatchZipApi,
} from "../lib/utils/print-links.util";

/**
 * `/p/[token]`, no login, noindex. Standalone print-shop folder view grouped
 * by order so the lab never mixes up people or envelopes.
 */
export async function PublicPrintBatchScreen({ token }: { token: string }) {
  const result = await getPublicPrintBatch(token);
  if (result.status === "not_found") notFound();

  return (
    <>
      <SiteHeader />
      <main id="contenido" className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
        {result.status !== "active" ? (
          <div className="mx-auto max-w-xl rounded-lg border border-dashed p-6 sm:p-8">
            <h1 className="text-2xl sm:text-3xl">
              {result.status === "revoked"
                ? "Este enlace ya no está disponible"
                : "Este lote de impresión venció"}
            </h1>
            <p className="mt-3 text-base text-muted-foreground">
              {result.status === "revoked"
                ? `El acceso a "${result.title}" fue cerrado por La Casa de Grado.`
                : `El enlace de "${result.title}" venció el ${formatDateLong(result.expiresAt)}. Escríbenos si necesitas que lo reactivemos.`}
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
              <div className="space-y-1.5">
                <p className="text-sm text-muted-foreground">
                  Lote de impresión · Creado el {formatDateTime(result.batch.createdAt)}
                </p>
                <h1 className="text-2xl sm:text-3xl">{result.batch.title}</h1>
                <p className="text-sm text-muted-foreground">
                  {result.batch.orders.length} pedido
                  {result.batch.orders.length === 1 ? "" : "s"} · {result.batch.totalPhotos} foto
                  {result.batch.totalPhotos === 1 ? "" : "s"} · Disponible hasta el{" "}
                  {formatDateLong(result.batch.expiresAt)}
                </p>
              </div>

              <Button asChild size="lg" className="h-11">
                <a href={publicPrintBatchZipApi(result.batch.token)}>
                  <FolderDown aria-hidden="true" />
                  Descargar todo (.zip)
                </a>
              </Button>
            </div>

            {result.batch.note ? (
              <div className="rounded-lg border-l-4 border-amber bg-muted/50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Instrucciones de impresión
                </p>
                <p className="mt-1 whitespace-pre-line text-sm">{result.batch.note}</p>
              </div>
            ) : null}

            <div className="space-y-8">
              {result.batch.orders.map((order) => (
                <section
                  key={order.orderId}
                  aria-labelledby={`order-${order.orderId}`}
                  className="space-y-4 rounded-lg border p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 id={`order-${order.orderId}`} className="text-lg font-semibold">
                          {order.customerLabel}
                        </h2>
                        <Badge variant="outline" className="font-mono text-xs">
                          {order.shortId}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {order.institutions.join(", ")} · {order.eventNames.join(", ")} ·{" "}
                        {order.photos.length} foto{order.photos.length === 1 ? "" : "s"}
                      </p>
                    </div>

                    <Button asChild variant="outline" size="sm">
                      <a href={publicPrintBatchZipApi(result.batch.token, order.orderId)}>
                        <Download aria-hidden="true" />
                        Descargar ZIP del pedido
                      </a>
                    </Button>
                  </div>

                  <ul className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                    {order.photos.map((photo) => {
                      const viewSrc = publicPrintBatchPhotoViewApi(
                        result.batch.token,
                        photo.photoId,
                      );
                      const downloadHref = publicPrintBatchPhotoDownloadApi(
                        result.batch.token,
                        photo.photoId,
                      );
                      return (
                        <li
                          key={photo.photoId}
                          className="overflow-hidden rounded-lg border bg-card"
                        >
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
                            <p className="text-xs text-muted-foreground">
                              {photo.width}×{photo.height}
                            </p>
                            <Button asChild variant="outline" size="sm" className="w-full">
                              <a href={downloadHref}>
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
              ))}
            </div>
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
