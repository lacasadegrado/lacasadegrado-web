import {
  emailButton,
  emailDetails,
  emailParagraph,
  emailQuote,
  escapeHtml,
  renderEmailLayout,
} from "@/common/lib/email/email-layout.util";
import { formatDateLong } from "@/common/lib/utils/date.util";

type PrintBatchEmailInput = {
  title: string;
  batchUrl: string;
  photoCount: number;
  orderCount: number;
  institutions: string[];
  note: string | null;
  expiresAt: Date;
  appUrl: string;
};

/** Sent to the print lab with the direct link to view and download the batch. */
export function buildPrintBatchEmail(input: PrintBatchEmailInput) {
  const photosLabel = `${input.photoCount} foto${input.photoCount === 1 ? "" : "s"}`;
  const ordersLabel = `${input.orderCount} pedido${input.orderCount === 1 ? "" : "s"}`;
  const institutions = input.institutions.join(", ") || "—";
  const expiresLabel = formatDateLong(input.expiresAt);

  const subject = `Fotos para imprimir · ${input.title} (${photosLabel})`;
  const text = [
    `Hola,`,
    ``,
    `Te compartimos el lote "${input.title}" de La Casa de Grado con ${photosLabel} (${ordersLabel}) para imprimir.`,
    `Institución: ${institutions}`,
    `Enlace disponible hasta: ${expiresLabel}`,
    ...(input.note ? [``, `Instrucciones:`, input.note] : []),
    ``,
    `Ver y descargar las fotos en alta resolución:`,
    input.batchUrl,
    ``,
    `Puedes descargar todo en un archivo ZIP ordenado por persona o foto por foto.`,
  ].join("\n");

  const html = renderEmailLayout({
    preheader: `${photosLabel} (${ordersLabel}) listas para imprimir.`,
    title: "Fotos listas para imprimir",
    appUrl: input.appUrl,
    footerNote: "Recibes este correo porque La Casa de Grado compartió un lote de impresión contigo.",
    bodyHtml:
      emailParagraph(
        `Te compartimos el lote <strong>${escapeHtml(input.title)}</strong> con <strong>${photosLabel}</strong> para imprimir.`,
      ) +
      emailDetails([
        { label: "Pedidos", value: ordersLabel },
        { label: "Fotos", value: photosLabel },
        { label: "Institución", value: escapeHtml(institutions) },
        { label: "Disponible hasta", value: escapeHtml(expiresLabel) },
      ]) +
      (input.note ? emailParagraph("<strong>Instrucciones:</strong>") + emailQuote(input.note) : "") +
      emailButton(input.batchUrl, "Ver y descargar fotos") +
      emailParagraph(
        "Dentro del enlace puedes descargar todo en un archivo ZIP ordenado por persona o bajar cada foto original por separado.",
        { muted: true },
      ),
  });

  return { subject, html, text };
}
