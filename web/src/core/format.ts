// Dates and numbers shown to the user.

/** "2026-11-27" -> "Nov 27, 2026" in English, the local form elsewhere. */
export function formatDate(iso: string, htmlLang: string): string {
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(htmlLang, { year: "numeric", month: "short", day: "numeric" }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" }).format(date);
  }
}

/** A number in the page's language (thousands separators, decimals as needed). */
export function formatNumber(n: number, htmlLang: string): string {
  return n.toLocaleString(htmlLang, { maximumFractionDigits: 2 });
}
