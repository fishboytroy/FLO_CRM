import { strict as assert } from "node:assert";
import { test } from "node:test";
import * as XLSX from "xlsx";
import { CONTACT_EXPORT_SELECT, contactExportRows, contactExportWhere, contactExportWorkbook } from "../lib/contact-export";

const account = {
  organizationId: "org-a",
  role: "owner",
  organization: { plan: "individual", status: "active" }
};

const example = {
  email: "captain@example.test",
  firstName: "Zoë",
  lastName: "=1+1",
  addressLine1: "123 Main St",
  addressLine2: "Unit 2",
  addressCity: "Brunswick",
  addressState: "ME",
  addressPostalCode: "04011"
};

test("individual account scope requires live membership in the same active organization", () => {
  assert.deepEqual(contactExportWhere("user-a", account), {
    organizationId: "org-a",
    organization: {
      plan: "individual",
      status: "active",
      memberships: { some: { userId: "user-a", role: "owner" } }
    }
  });
  assert.equal(contactExportWhere("", account), null);
  assert.equal(contactExportWhere("user-a", { ...account, role: "agent" }), null);
  assert.equal(contactExportWhere("user-a", { ...account, organization: { plan: "internal", status: "active" } }), null);
  assert.equal(contactExportWhere("user-a", { ...account, organization: { plan: "individual", status: "canceled" } }), null);
});

test("team agent is limited to assigned contacts; team owner can export the account", () => {
  const organization = { plan: "team", status: "active" };
  const agent = contactExportWhere("user-a", { ...account, organization, role: "agent" });
  assert.equal(agent?.assignedAgentId, "user-a");
  assert.equal(agent?.organizationId, "org-a");
  assert.equal(contactExportWhere("user-a", { ...account, organization })?.assignedAgentId, undefined);
  assert.equal("zipCode" in CONTACT_EXPORT_SELECT, false);
  assert.equal("notes" in CONTACT_EXPORT_SELECT, false);
});

test("XLS is a real BIFF8 workbook with Unicode, leading-zero ZIP and literal user text", () => {
  const file = contactExportWorkbook([example]);
  assert.equal(file.subarray(0, 8).toString("hex"), "d0cf11e0a1b11ae1");
  const parsed = XLSX.read(file, { type: "buffer" }).Sheets.Contacts;
  assert.deepEqual(XLSX.utils.sheet_to_json(parsed, { header: 1 }), [
    ["EMAIL ADDRESS", "FIRST NAME", "LAST NAME", "ADDRESS", "STATE ZIP US"],
    ["captain@example.test", "Zoë", "=1+1", "123 Main St, Unit 2, Brunswick", "ME 04011 US"]
  ]);
  assert.equal(parsed.C2.t, "s");
  assert.equal(parsed.C2.f, undefined);
});

test("missing emails and addresses stay blank and an empty export has headers", () => {
  assert.deepEqual(contactExportRows([{
    ...example, email: null, addressLine1: null, addressLine2: null,
    addressCity: null, addressState: null, addressPostalCode: null
  }])[1], ["", "Zoë", "=1+1", "", ""]);
  assert.equal(contactExportRows([]).length, 1);
});
