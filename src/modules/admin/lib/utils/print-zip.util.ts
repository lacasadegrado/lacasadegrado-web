import "server-only";

import { Readable } from "node:stream";

import { ZipArchive } from "archiver";

import { getObjectStream } from "@/common/lib/storage/storage.service";
import { formatDateTime } from "@/common/lib/utils/date.util";
import {
  attachmentDisposition,
  dedupeNames,
  zipSafeName,
} from "@/modules/purchases/lib/utils/filename.util";

export type PrintZipPhotoItem = {
  orderId: string;
  customerName: string | null;
  customerEmail: string;
  institution: string;
  eventName: string;
  originalKey: string;
  originalFilename: string;
};

/** Strips characters that can break folder names in ZIP extractors on Windows/macOS. */
function folderSafe(value: string, fallback: string): string {
  const cleaned = value
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/g, "");
  return cleaned.slice(0, 60) || fallback;
}

export function buildPrintManifest(input: {
  title: string;
  note?: string | null;
  items: PrintZipPhotoItem[];
}): string {
  const byOrder = new Map<
    string,
    {
      shortId: string;
      customer: string;
      institutions: Set<string>;
      events: Set<string>;
      files: string[];
    }
  >();

  for (const item of input.items) {
    let group = byOrder.get(item.orderId);
    if (!group) {
      group = {
        shortId: item.orderId.slice(0, 8).toUpperCase(),
        customer: item.customerName
          ? `${item.customerName} (${item.customerEmail})`
          : item.customerEmail,
        institutions: new Set(),
        events: new Set(),
        files: [],
      };
      byOrder.set(item.orderId, group);
    }
    group.institutions.add(item.institution);
    group.events.add(item.eventName);
    group.files.push(item.originalFilename);
  }

  const lines: string[] = [
    `LA CASA DE GRADO · ${input.title}`,
    `Generado: ${formatDateTime(new Date())}`,
    `Pedidos: ${byOrder.size} | Fotos para imprimir: ${input.items.length}`,
  ];

  if (input.note?.trim()) {
    lines.push("", "INSTRUCCIONES DE IMPRESIÓN:", input.note.trim());
  }

  lines.push("", "DETALLE POR PEDIDO:", "----------------------------------------");

  for (const group of byOrder.values()) {
    lines.push(
      `Pedido ${group.shortId} · ${group.customer}`,
      `Institución: ${[...group.institutions].join(", ")}`,
      `Evento: ${[...group.events].join(", ")}`,
      `Fotos (${group.files.length}):`,
      ...group.files.map((file) => `  - ${file}`),
      "",
    );
  }

  return lines.join("\n");
}

/**
 * Streams a stored ZIP (`store: true`, no recompression on already-compressed
 * photos) reading one R2 object at a time so memory stays flat.
 * When `grouped` is true (multi-order batch), files go under
 * `<Institucion>/<Persona - SHORTID>/<archivo>` so print envelopes stay sorted.
 */
export function streamPrintZipResponse(input: {
  items: PrintZipPhotoItem[];
  zipFilename: string;
  manifestText: string;
  grouped: boolean;
}): Response {
  const archive = new ZipArchive({ store: true });

  // Build unique paths per folder before streaming starts.
  const folderBuckets = new Map<string, PrintZipPhotoItem[]>();
  for (const item of input.items) {
    const folder = input.grouped
      ? `${folderSafe(item.institution, "Institucion")}/${folderSafe(
          `${item.customerName ?? item.customerEmail} - ${item.orderId.slice(0, 8).toUpperCase()}`,
          item.orderId.slice(0, 8).toUpperCase(),
        )}`
      : "";
    const bucket = folderBuckets.get(folder) ?? [];
    bucket.push(item);
    folderBuckets.set(folder, bucket);
  }

  const entries: { key: string; zipPath: string }[] = [];
  for (const [folder, bucket] of folderBuckets) {
    const names = dedupeNames(bucket.map((item) => zipSafeName(item.originalFilename)));
    bucket.forEach((item, index) => {
      entries.push({
        key: item.originalKey,
        zipPath: folder ? `${folder}/${names[index]}` : names[index],
      });
    });
  }

  const pump = async () => {
    const manifestDone = new Promise<void>((resolve) => archive.once("entry", () => resolve()));
    archive.append(Buffer.from(input.manifestText, "utf8"), { name: "RESUMEN.txt" });
    await manifestDone;

    for (const entry of entries) {
      const body = await getObjectStream(entry.key);
      const entryDone = new Promise<void>((resolve) => archive.once("entry", () => resolve()));
      archive.append(body, { name: entry.zipPath });
      await entryDone;
    }
    await archive.finalize();
  };

  pump().catch((error: unknown) => {
    console.error("[prints] zip stream failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    archive.destroy(error instanceof Error ? error : new Error(String(error)));
  });

  return new Response(Readable.toWeb(archive) as ReadableStream, {
    status: 200,
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "application/zip",
      "Content-Disposition": attachmentDisposition(input.zipFilename),
    },
  });
}
