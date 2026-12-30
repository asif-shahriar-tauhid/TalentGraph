const FORMULA_PREFIX = /^[\t\r\n ]*[=+\-@]|^[\t\r]/;

/** Neutralizes spreadsheet formula prefixes and quotes CSV cells. */
export function escapeCsvCell(value: string): string {
  const safe = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Serializes rows into RFC-4180 CRLF CSV text with formula-injection protection. */
export function serializeCsv(rows: string[][]): string {
  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
}

/** Triggers a UTF-8 BOM CSV download with formula-injection protection. */
export function downloadCsv(filename: string, rows: string[][]): void {
  const contents = serializeCsv(rows);
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", contents], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
