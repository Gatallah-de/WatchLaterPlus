/** RFC 4180 CSV writing that is safe to open in spreadsheet programs. */

export interface CsvColumn<Row> {
  header: string;
  value: (row: Row) => string;
}

export interface CsvOptions {
  /** Prepend a UTF-8 byte order mark so Excel does not misread non-ASCII text. Default true. */
  bom?: boolean;
}

/**
 * Cells starting with these are run as formulas by Excel, LibreOffice and Google Sheets, even
 * when quoted (OWASP "CSV injection"). A leading apostrophe makes them plain text.
 */
const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]|^\s|\s$/;

export function escapeCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv<Row>(
  rows: readonly Row[],
  columns: readonly CsvColumn<Row>[],
  { bom = true }: CsvOptions = {},
): string {
  const lines = [columns.map((c) => escapeCell(c.header)).join(",")];
  for (const row of rows) lines.push(columns.map((c) => escapeCell(c.value(row))).join(","));
  return (bom ? "\uFEFF" : "") + lines.join("\r\n") + "\r\n";
}
