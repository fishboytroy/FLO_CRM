import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { CONTACT_COLUMNS, contactExportWorkbook } from "../lib/contact-export";
import { contactIdentity, parseContactFile, validateContact } from "../lib/contact-import";

const example = {
  email: "ZoE@example.test", firstName: "Zoë", lastName: "Test",
  addressLine1: "123 Main St", addressLine2: "Unit 2", addressCity: "Brunswick",
  addressState: "ME", addressPostalCode: "04011"
};
const csv = (lines: string[]) => Buffer.from([CONTACT_COLUMNS.join(","), ...lines].join("\n"));

test("single entry requires names, validates email and ZIP, and preserves leading zeroes", () => {
  assert.deepEqual(validateContact(example), { ...example, email: "zoe@example.test" });
  assert.equal(validateContact({ ...example, lastName: "" }), null);
  assert.equal(validateContact({ ...example, email: "invalid" }), null);
  assert.equal(validateContact({ ...example, addressPostalCode: "4011" }), null);
  assert.equal(validateContact({ ...example, email: "" })?.email, "");
});

test("the workbook produced by Export can be imported with the same headings and values", () => {
  assert.deepEqual(parseContactFile("export.xls", contactExportWorkbook([example])),
    { rows: [{ ...example, email: "zoe@example.test" }], errors: [] });
});

test("multiple CSV rows accept quoted addresses and retain ZIP+4 as text", () => {
  const result = parseContactFile("batch.csv", csv([
    'zoe@example.test,Zoë,Test,"123 Main St, Unit 2, Brunswick",ME 04011 US',
    'another@example.test,Ada,Test,"11 Second Ave, Lafayette",LA 70503-0001 US'
  ]));
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[1].addressPostalCode, "70503-0001");
  assert.equal(result.rows[1].addressCity, "Lafayette");
});

test("bad rows are reported without returning any valid rows for partial import", () => {
  const result = parseContactFile("batch.csv", csv(["a@example.test,A,B,,", "invalid,A,B,,"]));
  assert.deepEqual(result.rows, []);
  assert.match(result.errors[0], /Row 3/);
});

test("rejects unsupported headers, disguised files, oversize uploads and excessive records", () => {
  assert.match(parseContactFile("bad.csv", Buffer.from("something,else\n0,1")).errors[0], /headers/);
  assert.match(parseContactFile("bad.xls", Buffer.from("not excel")).errors[0], /UTF-8/);
  assert.match(parseContactFile("large.csv", Buffer.alloc(1_000_001)).errors[0], /1 MB/);
  assert.match(parseContactFile("many.csv", csv(Array(501).fill("a@example.test,A,B,,"))).errors[0], /500/);
});

test("rejects workbook formula cells instead of importing their cached values", () => {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([CONTACT_COLUMNS, ["a@example.test", "A", "B", "", ""]]);
  sheet.B2 = { t: "n", v: 2, f: "1+1" };
  XLSX.utils.book_append_sheet(book, sheet, "Contacts");
  assert.match(parseContactFile("formula.xls", XLSX.write(book, { bookType: "biff8", type: "buffer" })).errors[0], /Row 2/);
});

test("duplicate identity is case-insensitive and distinct addresses can distinguish email-less contacts", () => {
  assert.equal(contactIdentity(example), contactIdentity({ ...example, email: "zoe@example.test" }));
  assert.notEqual(contactIdentity({ ...example, email: null }), contactIdentity({ ...example, email: "", addressPostalCode: "04005" }));
});
