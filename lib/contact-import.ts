import * as XLSX from "xlsx";
import { z } from "zod";
import { CONTACT_COLUMNS, type ExportContact } from "./contact-export";

export const IMPORT_MAX_ROWS = 500;
export const IMPORT_MAX_BYTES = 1_000_000;

const shortText = (limit: number) => z.string().trim().max(limit).regex(/^[^\u0000-\u001f\u007f]*$/);
export const contactFields = {
  email: shortText(254).pipe(z.string().email().or(z.literal(""))),
  firstName: shortText(100).min(1),
  lastName: shortText(100).min(1),
  addressLine1: shortText(250),
  addressLine2: shortText(100),
  addressCity: shortText(100),
  addressState: shortText(2).regex(/^(?:[A-Za-z]{2})?$/),
  addressPostalCode: shortText(10).regex(/^(?:\d{5}(?:-\d{4})?)?$/)
};
const schema = z.object(contactFields);
export const contactFieldNames = Object.keys(contactFields) as (keyof typeof contactFields)[];
type Input = z.infer<typeof schema>;
type Result = { rows: Input[]; errors: string[] };

export function validateContact(raw: Record<string, unknown>): Input | null {
  const result = schema.safeParse(raw);
  if (!result.success) return null;
  return { ...result.data, email: result.data.email.toLowerCase(), addressState: result.data.addressState.toUpperCase() };
}

export function contactIdentity(row: ExportContact): string {
  if (row.email?.trim()) return "email:" + row.email.trim().toLowerCase();
  return "record:" + JSON.stringify([
    row.firstName, row.lastName, row.addressLine1, row.addressLine2, row.addressCity,
    row.addressState, row.addressPostalCode
  ].map((v) => (v ?? "").trim().toLowerCase()));
}

function parseAddress(address: string, region: string) {
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  // The five-column format flattens the original address. Split conventional
  // street[, unit], city values; keep ambiguous freeform text intact.
  const unit = /^(?:#|apt\b|unit\b|suite\b|ste\b)/i;
  const city = parts.length === 2 && !unit.test(parts[1]) && !/\d/.test(parts[1]) ? parts[1]
    : parts.length === 3 && unit.test(parts[1]) && !/\d/.test(parts[2]) ? parts[2] : "";
  const line2 = parts.length >= 2 && unit.test(parts[1]) && (parts.length === 2 || city) ? parts[1] : "";
  const tail = region.trim().toUpperCase().replace(/\s+US$/, "");
  const parsed = /^(?:([A-Z]{2})(?:\s+(\d{5}(?:-\d{4})?))?|(\d{5}(?:-\d{4})?))?$/.exec(tail);
  if (!parsed) return null;
  return { addressLine1: city || line2 ? parts[0] : address.trim(), addressLine2: line2,
    addressCity: city, addressState: parsed[1] ?? "", addressPostalCode: parsed[2] ?? parsed[3] ?? "" };
}

export function parseContactFile(filename: string, data: Buffer): Result {
  const error = (message: string): Result => ({ rows: [], errors: [message] });
  if (!data.byteLength || data.byteLength > IMPORT_MAX_BYTES) return error("Use a file smaller than 1 MB.");
  const csv = /\.csv$/i.test(filename);
  const xls = /\.xls$/i.test(filename) && data.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1";
  if (!csv && !xls) return error("Use an Excel .xls or UTF-8 .csv file.");
  try {
    const content = csv ? new TextDecoder("utf-8", { fatal: true }).decode(data) : data;
    if (typeof content === "string" && content.includes("\0")) return error("Use a UTF-8 CSV file.");
    const book = XLSX.read(content, {
      type: csv ? "string" : "buffer", raw: true, sheetRows: IMPORT_MAX_ROWS + 2,
      sheets: 0, cellFormula: true, cellHTML: false
    });
    const sheet = book.Sheets[book.SheetNames[0]];
    if (!sheet?.["!ref"]) return error("The first sheet is empty.");
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    if (range.s.r !== 0 || range.s.c !== 0 || range.e.c !== 4) return error("Put the five export headers in columns A–E of the first sheet.");
    if (range.e.r > IMPORT_MAX_ROWS) return error("Import up to 500 rows at a time.");
    const value = (r: number, c: number) => {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })];
      if (cell?.f || (cell && !["s", "str", "z"].includes(cell.t))) return null;
      return String(cell?.v ?? "");
    };
    const normalize = (v: string) => v.replace(/^\uFEFF/, "").trim().replace(/\s+/g, " ").toUpperCase();
    if (!CONTACT_COLUMNS.every((heading, c) => normalize(value(0, c) ?? "") === heading)) {
      return error("Use these headers in order: " + CONTACT_COLUMNS.join(", ") + ".");
    }
    const rows: Input[] = [];
    const errors: string[] = [];
    for (let r = 1; r <= range.e.r; r++) {
      const values = CONTACT_COLUMNS.map((_, c) => value(r, c));
      if (values.some((v) => v === null)) {
        errors.push(`Row ${r + 1}: Use plain text cells, not formulas or numbers.`);
        continue;
      }
      const [email, firstName, lastName, address, region] = values as string[];
      if (values.every((v) => !v?.trim())) continue;
      const parts = parseAddress(address, region);
      const row = parts && validateContact({ email, firstName, lastName, ...parts });
      if (!row) errors.push(`Row ${r + 1}: Check the name, email, and mailing address format.`);
      else rows.push(row);
    }
    if (errors.length) return { rows: [], errors };
    return rows.length ? { rows, errors: [] } : error("There are no contacts to import.");
  } catch {
    return error("This file couldn’t be read. Use an Excel .xls or UTF-8 .csv file.");
  }
}
