"use client";

import { Download, ExternalLink, Mail, MessageCircle, Send } from "lucide-react";
import { useState, useTransition } from "react";

import { CopyButton } from "@/common/components/copy-button/copy-button";
import { Alert, AlertDescription } from "@/common/components/ui/alert";
import { Button } from "@/common/components/ui/button";
import { Checkbox } from "@/common/components/ui/checkbox";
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
import { NativeSelect, NativeSelectOption } from "@/common/components/ui/native-select";
import { Textarea } from "@/common/components/ui/textarea";

import {
  createPrintBatchAction,
  sendPrintBatchEmailAction,
  type CreatePrintBatchActionResult,
} from "../../lib/actions/print.action";
import { ADMIN_PATHS } from "../../lib/constants/admin.constants";
import type { PrintShopContact } from "../../lib/types/print.types";
import {
  buildPrintBatchWhatsAppUrl,
  publicPrintBatchPath,
} from "../../lib/utils/print-links.util";

type CreatedBatch = Extract<CreatePrintBatchActionResult, { ok: true }>["batch"];

type CreatePrintBatchDialogProps = {
  orderIds: string[];
  photoCount: number;
  defaultTitle: string;
  contact: PrintShopContact;
  triggerLabel?: string;
  triggerVariant?: "default" | "outline" | "secondary";
  triggerSize?: "default" | "sm";
  disabled?: boolean;
  onCreated?: () => void;
};

export function CreatePrintBatchDialog({
  orderIds,
  photoCount,
  defaultTitle,
  contact,
  triggerLabel = "Enviar a imprenta",
  triggerVariant = "default",
  triggerSize = "sm",
  disabled = false,
  onCreated,
}: CreatePrintBatchDialogProps) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(defaultTitle);
  const [note, setNote] = useState(contact.defaultNote ?? "");
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [sendEmail, setSendEmail] = useState(Boolean(contact.email));
  const [recipientEmail, setRecipientEmail] = useState(contact.email ?? "");
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedBatch | null>(null);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [sendingEmail, startEmailTransition] = useTransition();

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      setTitle(defaultTitle);
      setNote(contact.defaultNote ?? "");
      setExpiresInDays(7);
      setSendEmail(Boolean(contact.email));
      setRecipientEmail(contact.email ?? "");
      setError(null);
      setCreated(null);
      setEmailStatus(null);
    }
  }

  function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createPrintBatchAction({
        orderIds,
        title,
        note,
        expiresInDays,
        sendEmail,
        recipientEmail,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setCreated(result.batch);
      if (result.batch.emailed && result.batch.recipientEmail) {
        setEmailStatus(`Correo enviado a ${result.batch.recipientEmail}.`);
      } else if (sendEmail) {
        setEmailStatus("El lote se creó, pero no pudimos enviar el correo.");
      }
      onCreated?.();
    });
  }

  function handleSendEmailLater(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!created) return;
    const formData = new FormData(event.currentTarget);
    startEmailTransition(async () => {
      const result = await sendPrintBatchEmailAction({ status: "idle" }, formData);
      setEmailStatus(result.status === "success" || result.status === "error" ? result.message ?? null : null);
      if (result.status === "success") {
        setCreated({ ...created, emailed: true });
      }
    });
  }

  const summaryLabel = `${orderIds.length} pedido${orderIds.length === 1 ? "" : "s"} · ${photoCount} foto${photoCount === 1 ? "" : "s"}`;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant={triggerVariant} size={triggerSize} disabled={disabled}>
          <Send aria-hidden="true" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{created ? "Lote listo para la imprenta" : "Enviar a imprenta"}</DialogTitle>
          <DialogDescription>
            {created
              ? `Enlace privado creado con ${summaryLabel}.`
              : `Genera un enlace temporal (sin login) o descarga un ZIP ordenado con ${summaryLabel}.`}
          </DialogDescription>
        </DialogHeader>

        {!created ? (
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="batch-title">Nombre del lote</Label>
              <Input
                id="batch-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                maxLength={120}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="batch-note">Instrucciones para la imprenta (opcional)</Label>
              <Textarea
                id="batch-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="Ej. Tamaño, tipo de papel, observaciones…"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="batch-expiry">Vigencia del enlace</Label>
              <NativeSelect
                id="batch-expiry"
                value={String(expiresInDays)}
                onChange={(e) => setExpiresInDays(Number(e.target.value))}
              >
                <NativeSelectOption value="7">7 días</NativeSelectOption>
                <NativeSelectOption value="14">14 días</NativeSelectOption>
                <NativeSelectOption value="30">30 días</NativeSelectOption>
              </NativeSelect>
            </div>

            <div className="space-y-3 rounded-md border p-3">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="batch-send-email"
                  checked={sendEmail}
                  onCheckedChange={(checked) => setSendEmail(checked === true)}
                />
                <Label htmlFor="batch-send-email">Enviar enlace por correo ahora</Label>
              </div>
              {sendEmail ? (
                <div className="space-y-1.5">
                  <Label htmlFor="batch-email">Correo de la imprenta</Label>
                  <Input
                    id="batch-email"
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="imprenta@correo.com"
                    required
                  />
                </div>
              ) : null}
            </div>

            {error ? (
              <Alert role="alert">
                <AlertDescription>{error}</AlertDescription>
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
                {pending ? "Creando enlace…" : "Crear enlace"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="created-batch-url">Enlace para compartir</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="created-batch-url"
                  readOnly
                  value={created.url}
                  className="font-mono text-xs"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <CopyButton
                  text={created.url}
                  label="Copiar"
                  copiedLabel="Copiado"
                  variant="outline"
                  size="sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm">
                <a
                  href={buildPrintBatchWhatsAppUrl({
                    whatsapp: contact.whatsapp,
                    title: created.title,
                    batchUrl: created.url,
                    photoCount: created.photoCount,
                    orderCount: created.orderCount,
                    note: created.note,
                  })}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle aria-hidden="true" />
                  Enviar por WhatsApp
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={ADMIN_PATHS.printBatchZipApi(created.id)}>
                  <Download aria-hidden="true" />
                  Descargar ZIP
                </a>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <a
                  href={publicPrintBatchPath(created.token)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink aria-hidden="true" />
                  Abrir vista imprenta
                </a>
              </Button>
            </div>

            {emailStatus ? (
              <Alert role="status">
                <AlertDescription>{emailStatus}</AlertDescription>
              </Alert>
            ) : null}

            {!created.emailed ? (
              <form
                onSubmit={handleSendEmailLater}
                className="flex flex-wrap items-end gap-2 rounded-md border p-3"
              >
                <input type="hidden" name="batchId" value={created.id} />
                <div className="min-w-48 flex-1 space-y-1.5">
                  <Label htmlFor="send-later-email">Enviar por correo</Label>
                  <Input
                    id="send-later-email"
                    name="recipientEmail"
                    type="email"
                    defaultValue={recipientEmail || contact.email || ""}
                    placeholder="imprenta@correo.com"
                    required
                  />
                </div>
                <Button type="submit" variant="outline" size="sm" disabled={sendingEmail}>
                  <Mail aria-hidden="true" />
                  {sendingEmail ? "Enviando…" : "Enviar correo"}
                </Button>
              </form>
            ) : null}

            <div className="flex justify-end">
              <Button type="button" onClick={() => setOpen(false)}>
                Listo
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
