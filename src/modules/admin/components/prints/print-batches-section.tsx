"use client";

import { Ban, CalendarPlus, Download, ExternalLink, Mail, MessageCircle } from "lucide-react";
import { useActionState, useState } from "react";

import { CopyButton } from "@/common/components/copy-button/copy-button";
import { Alert, AlertDescription } from "@/common/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/common/components/ui/alert-dialog";
import { Badge } from "@/common/components/ui/badge";
import { Button } from "@/common/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/common/components/ui/dialog";
import { Input } from "@/common/components/ui/input";
import { Label } from "@/common/components/ui/label";
import { formatDateLong, formatDateTime } from "@/common/lib/utils/date.util";

import {
  extendPrintBatchAction,
  revokePrintBatchAction,
  sendPrintBatchEmailAction,
} from "../../lib/actions/print.action";
import { ADMIN_PATHS } from "../../lib/constants/admin.constants";
import type { ActionState } from "../../lib/types/admin.types";
import type { PrintBatchSummary, PrintShopContact } from "../../lib/types/print.types";
import {
  buildPrintBatchWhatsAppUrl,
  publicPrintBatchPath,
} from "../../lib/utils/print-links.util";

const IDLE: ActionState = { status: "idle" };

function SendBatchEmailDialog({
  batch,
  defaultEmail,
}: {
  batch: PrintBatchSummary;
  defaultEmail: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(
    async (prev: ActionState, formData: FormData) => {
      const result = await sendPrintBatchEmailAction(prev, formData);
      if (result.status === "success") setOpen(false);
      return result;
    },
    IDLE,
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Mail aria-hidden="true" />
          {batch.emailedAt ? "Reenviar correo" : "Enviar correo"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Enviar lote por correo</DialogTitle>
          <DialogDescription>
            Enviaremos el enlace de <strong>{batch.title}</strong> ({batch.photoCount} fotos) a la
            imprenta.
          </DialogDescription>
        </DialogHeader>
        <form key={open ? "open" : "closed"} action={action} className="space-y-4">
          <input type="hidden" name="batchId" value={batch.id} />
          <div className="space-y-2">
            <Label htmlFor={`email-${batch.id}`}>Correo</Label>
            <Input
              id={`email-${batch.id}`}
              name="recipientEmail"
              type="email"
              defaultValue={batch.recipientEmail ?? defaultEmail}
              placeholder="imprenta@correo.com"
              required
            />
          </div>
          {state.status === "error" ? (
            <Alert role="alert">
              <AlertDescription>{state.message}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Enviando…" : "Enviar"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BatchCard({
  batch,
  batchUrl,
  contact,
}: {
  batch: PrintBatchSummary;
  batchUrl: string;
  contact: PrintShopContact;
}) {
  const [extendState, extendAction, extending] = useActionState(extendPrintBatchAction, IDLE);
  const [revokeState, revokeAction, revoking] = useActionState(revokePrintBatchAction, IDLE);

  const isRevoked = batch.status === "revoked";
  const isActive = batch.status === "active";

  return (
    <li className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">{batch.title}</h3>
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
          <p className="text-sm text-muted-foreground">
            {batch.orderCount} pedido{batch.orderCount === 1 ? "" : "s"} · {batch.photoCount} foto
            {batch.photoCount === 1 ? "" : "s"}
            {batch.institutions.length > 0 ? ` · ${batch.institutions.join(", ")}` : ""}
          </p>
          <p className="text-xs text-muted-foreground">
            Creado el {formatDateTime(batch.createdAt)} ·{" "}
            {isRevoked && batch.revokedAt
              ? `revocado el ${formatDateTime(batch.revokedAt)}`
              : `${isActive ? "vence" : "venció"} el ${formatDateLong(batch.expiresAt)}`}
            {batch.emailedAt && batch.recipientEmail
              ? ` · enviado a ${batch.recipientEmail} (${formatDateTime(batch.emailedAt)})`
              : ""}
          </p>
          <p className="text-xs text-muted-foreground">
            {batch.downloadCount === 0
              ? batch.lastAccessedAt
                ? `Abierto el ${formatDateTime(batch.lastAccessedAt)} (sin descargas todavía)`
                : "Sin abrir todavía"
              : `${batch.downloadCount} descarga${batch.downloadCount === 1 ? "" : "s"}${
                  batch.lastAccessedAt ? ` · último acceso ${formatDateTime(batch.lastAccessedAt)}` : ""
                }`}
          </p>
          {batch.note ? (
            <p className="mt-1 rounded bg-muted/60 px-2.5 py-1.5 text-xs text-foreground">
              {batch.note}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isActive ? (
            <>
              <CopyButton
                text={batchUrl}
                label="Copiar enlace"
                copiedLabel="Copiado"
                variant="outline"
                size="sm"
              />
              <Button asChild variant="outline" size="sm">
                <a
                  href={buildPrintBatchWhatsAppUrl({
                    whatsapp: contact.whatsapp,
                    title: batch.title,
                    batchUrl,
                    photoCount: batch.photoCount,
                    orderCount: batch.orderCount,
                    note: batch.note,
                  })}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle aria-hidden="true" />
                  WhatsApp
                </a>
              </Button>
              <SendBatchEmailDialog batch={batch} defaultEmail={contact.email ?? ""} />
              <Button asChild variant="ghost" size="sm">
                <a href={publicPrintBatchPath(batch.token)} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden="true" />
                  Abrir
                </a>
              </Button>
            </>
          ) : null}

          <Button asChild variant="outline" size="sm">
            <a href={ADMIN_PATHS.printBatchZipApi(batch.id)}>
              <Download aria-hidden="true" />
              ZIP
            </a>
          </Button>

          {!isRevoked ? (
            <form action={extendAction}>
              <input type="hidden" name="batchId" value={batch.id} />
              <input type="hidden" name="extraDays" value="7" />
              <Button type="submit" variant="ghost" size="sm" disabled={extending}>
                <CalendarPlus aria-hidden="true" />
                {extending ? "Extendiendo…" : "+7 días"}
              </Button>
            </form>
          ) : null}

          {!isRevoked ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="ghost" size="sm" disabled={revoking}>
                  <Ban aria-hidden="true" />
                  Revocar
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>¿Revocar enlace de &ldquo;{batch.title}&rdquo;?</AlertDialogTitle>
                  <AlertDialogDescription>
                    La imprenta dejará de poder ver o descargar las fotos desde este enlace. No se
                    puede deshacer.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <form action={revokeAction}>
                    <input type="hidden" name="batchId" value={batch.id} />
                    <AlertDialogAction type="submit">Sí, revocar</AlertDialogAction>
                  </form>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </div>
      </div>

      {extendState.status === "error" ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {extendState.message}
        </p>
      ) : null}
      {revokeState.status === "error" ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {revokeState.message}
        </p>
      ) : null}
    </li>
  );
}

export function PrintBatchesSection({
  batches,
  appUrl,
  contact,
}: {
  batches: PrintBatchSummary[];
  appUrl: string;
  contact: PrintShopContact;
}) {
  if (batches.length === 0) return null;

  const base = appUrl.replace(/\/$/, "");
  return (
    <section aria-labelledby="batches-heading" className="space-y-4">
      <div>
        <h2 id="batches-heading" className="text-lg font-semibold">
          Lotes enviados a imprenta
        </h2>
        <p className="text-sm text-muted-foreground">
          Enlaces compartidos con la imprenta. Puedes copiar el link, reenviarlo o revocarlo en
          cualquier momento.
        </p>
      </div>
      <ul className="space-y-3">
        {batches.map((batch) => (
          <BatchCard
            key={batch.id}
            batch={batch}
            batchUrl={`${base}${publicPrintBatchPath(batch.token)}`}
            contact={contact}
          />
        ))}
      </ul>
    </section>
  );
}
