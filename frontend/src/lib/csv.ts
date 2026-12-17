const FORMULA_PREFIX = /^[\t\r ]*[=+\-@]|^[\t\r]/;

/** Neutralizes spreadsheet formula prefixes and quotes CSV cells. */
export function escapeCsvCell(value: string): string {
  const safe = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Triggers a UTF-8 BOM CSV download with formula-injection protection. */
export function downloadCsv(filename: string, rows: string[][]): void {
  const contents = rows
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", contents], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
