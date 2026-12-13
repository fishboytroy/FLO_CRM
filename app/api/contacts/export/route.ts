import { getContactExportScope } from "@/lib/contact-export-access";
import { CONTACT_EXPORT_LIMIT, CONTACT_EXPORT_SELECT, contactExportWorkbook } from "@/lib/contact-export";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function message(text: string, status: number) {
  return new Response(text, { status, headers: { ...privateHeaders, "Content-Type": "text/plain; charset=utf-8" } });
}

export async function POST(request: Request) {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && !["same-origin", "none"].includes(fetchSite)) {
    return message("Open Contacts in the CRM to download an export.", 403);
  }

  const scope = await getContactExportScope();
  if (scope.status !== 200) return message("You do not have access to export contacts for this account.", scope.status);

  const contacts = await prisma.lead.findMany({
    where: scope.where,
    select: CONTACT_EXPORT_SELECT,
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    take: CONTACT_EXPORT_LIMIT + 1
  });
  if (contacts.length > CONTACT_EXPORT_LIMIT) {
    return message("This account exceeds the 65,535-contact limit for .xls. No partial file was downloaded.", 413);
  }
  const data = contactExportWorkbook(contacts);
  if (data.byteLength > 4_000_000) {
    return message("This account is too large for one download. No partial file was downloaded.", 413);
  }
  const date = new Date().toISOString().slice(0, 10);

  return new Response(new Uint8Array(data), {
    headers: {
      ...privateHeaders,
      "Content-Type": "application/vnd.ms-excel",
      "Content-Disposition": `attachment; filename="crm-contacts-${date}.xls"`
    }
  });
}
