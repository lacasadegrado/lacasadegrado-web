"use client";

import { Settings2 } from "lucide-react";
import { useActionState, useState } from "react";

import { Alert, AlertDescription } from "@/common/components/ui/alert";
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
import { Textarea } from "@/common/components/ui/textarea";

import { savePrintShopSettingsAction } from "../../lib/actions/print.action";
import type { ActionState } from "../../lib/types/admin.types";
import type { PrintShopContact } from "../../lib/types/print.types";

const IDLE: ActionState = { status: "idle" };

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm font-medium">
      {message}
    </p>
  );
}

export function PrintShopContactDialog({ contact }: { contact: PrintShopContact }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(
    async (previous: ActionState, formData: FormData) => {
      const result = await savePrintShopSettingsAction(previous, formData);
      if (result.status === "success") setOpen(false);
      return result;
    },
    IDLE,
  );
  const errors = state.status === "error" ? (state.fieldErrors ?? {}) : {};

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Settings2 aria-hidden="true" />
          {contact.name ? `Imprenta: ${contact.name}` : "Contacto de imprenta"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Contacto de la imprenta</DialogTitle>
          <DialogDescription>
            Se usa para prellenar el correo, WhatsApp e instrucciones al enviar lotes a imprimir.
          </DialogDescription>
        </DialogHeader>
        <form
          key={open ? "open" : "closed"}
          action={action}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-2">
            <Label htmlFor="print-shop-name">Nombre (opcional)</Label>
            <Input
              id="print-shop-name"
              name="name"
              defaultValue={contact.name ?? ""}
              placeholder="Ej. Foto Estudio Central"
              aria-invalid={Boolean(errors.name) || undefined}
            />
            <FieldError id="print-shop-name-error" message={errors.name} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="print-shop-email">Correo (opcional)</Label>
            <Input
              id="print-shop-email"
              name="email"
              type="email"
              defaultValue={contact.email ?? ""}
              placeholder="imprenta@correo.com"
              aria-invalid={Boolean(errors.email) || undefined}
            />
            <FieldError id="print-shop-email-error" message={errors.email} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="print-shop-whatsapp">WhatsApp (opcional)</Label>
            <Input
              id="print-shop-whatsapp"
              name="whatsapp"
              defaultValue={contact.whatsapp ?? ""}
              placeholder="0412-1234567 o 584121234567"
              aria-invalid={Boolean(errors.whatsapp) || undefined}
            />
            <FieldError id="print-shop-whatsapp-error" message={errors.whatsapp} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="print-shop-note">Instrucciones por defecto (opcional)</Label>
            <Textarea
              id="print-shop-note"
              name="defaultNote"
              rows={3}
              defaultValue={contact.defaultNote ?? ""}
              placeholder="Ej. Papel mate, tamaño 20×25 cm (8×10), sin bordes."
              aria-invalid={Boolean(errors.defaultNote) || undefined}
            />
            <FieldError id="print-shop-note-error" message={errors.defaultNote} />
          </div>

          {state.status === "error" && !state.fieldErrors ? (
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
              {pending ? "Guardando…" : "Guardar contacto"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
