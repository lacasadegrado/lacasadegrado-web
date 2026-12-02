/** Default number of days newly uploaded photos stay available for print. */
export const DEFAULT_PRINT_WINDOW_DAYS = 5;

const TIME_ZONE = "America/Caracas";

const caracasIsoDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const caracasYear = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  year: "numeric",
});

const deadlineShort = new Intl.DateTimeFormat("es-VE", {
  day: "numeric",
  month: "short",
  timeZone: TIME_ZONE,
});

const deadlineWithYear = new Intl.DateTimeFormat("es-VE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: TIME_ZONE,
});

/**
 * Resolves the print-purchase deadline for a photo uploaded at `uploadedAt`:
 * - `null`: unlimited
 * - `<= 0`: epoch sentinel (prints disabled / digital-only)
 * - `> 0`: 23:59:59.999 VET on the calendar day `printWindowDays` days after upload
 */
export function computePrintAvailableUntil(
  printWindowDays: number | null,
  uploadedAt: Date = new Date(),
): Date | null {
  if (printWindowDays === null) return null;
  if (printWindowDays <= 0) return new Date(0);

  const isoToday = caracasIsoDate.format(uploadedAt);
  const [year, month, day] = isoToday.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + printWindowDays));
  const targetIso = target.toISOString().slice(0, 10);
  // Venezuela has no DST (UTC-04:00 year-round).
  return new Date(`${targetIso}T23:59:59.999-04:00`);
}

export function isPrintAvailable(
  printAvailableUntil: Date | null,
  now: Date = new Date(),
): boolean {
  return printAvailableUntil === null || printAvailableUntil.getTime() > now.getTime();
}

export function isPrintDisabled(printAvailableUntil: Date | null): boolean {
  return printAvailableUntil !== null && printAvailableUntil.getTime() <= 0;
}

export function formatPrintDeadline(date: Date, now: Date = new Date()): string {
  const sameYear = caracasYear.format(date) === caracasYear.format(now);
  return sameYear ? deadlineShort.format(date) : deadlineWithYear.format(date);
}
