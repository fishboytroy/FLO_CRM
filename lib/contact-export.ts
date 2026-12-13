import type { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";

export const CONTACT_EXPORT_LIMIT = 65535; // BIFF8 permits 65,536 rows, including the heading.
export const CONTACT_EXPORT_SELECT = {
  email: true,
  firstName: true,
  lastName: true,
  addressLine1: true,
  addressLine2: true,
  addressCity: true,
  addressState: true,
  addressPostalCode: true
} as const satisfies Prisma.LeadSelect;

export type ExportContact = Prisma.LeadGetPayload<{ select: typeof CONTACT_EXPORT_SELECT }>;

type ExportAccount = {
  organizationId: string;
  role: string;
  organization: { plan: string; status: string };
};

export function contactExportWhere(userId: string, account: ExportAccount): Prisma.LeadWhereInput | null {
  if (!userId || !account.organizationId || !["active", "trialing"].includes(account.organization.status)) return null;
  const { plan, status } = account.organization;
  const { role } = account;
  const allowed = plan === "individual" ? role === "owner" :
    plan === "team" && ["owner", "admin", "agent"].includes(role);
  if (!allowed) return null;

  return {
    organizationId: account.organizationId,
    // Check live membership again in the data query, even if role/access changed
    // during the request. Never derive ownership from mailing or allocation ZIP.
    organization: {
      plan: plan as "individual" | "team",
      status: status as "active" | "trialing",
      memberships: { some: { userId, role: role as "owner" | "admin" | "agent" } }
    },
    ...(role === "agent" ? { assignedAgentId: userId } : {})
  };
}

export const CONTACT_COLUMNS = ["EMAIL ADDRESS", "FIRST NAME", "LAST NAME", "ADDRESS", "STATE ZIP US"];
const clean = (value: string | null) => (value ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").trim();

export function contactExportRows(contacts: ExportContact[]): string[][] {
  return [CONTACT_COLUMNS, ...contacts.map((contact) => {
    const state = clean(contact.addressState);
    const zip = clean(contact.addressPostalCode);
    return [
      clean(contact.email),
      clean(contact.firstName),
      clean(contact.lastName),
      [contact.addressLine1, contact.addressLine2, contact.addressCity].map(clean).filter(Boolean).join(", "),
      [state, zip, state && zip ? "US" : ""].filter(Boolean).join(" ")
    ];
  })];
}

export function contactExportWorkbook(contacts: ExportContact[]): Buffer {
  if (contacts.length > CONTACT_EXPORT_LIMIT) throw new RangeError("Too many contacts for an Excel 97–2003 worksheet");
  // aoa_to_sheet receives strings only. Formula-looking input remains literal text,
  // and mailing ZIPs with leading zeroes are not converted to numbers.
  const sheet = XLSX.utils.aoa_to_sheet(contactExportRows(contacts));
  sheet["!cols"] = [36, 20, 22, 55, 20].map((wch) => ({ wch }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Contacts");
  return XLSX.write(workbook, { bookType: "biff8", type: "buffer" }) as Buffer;
}
