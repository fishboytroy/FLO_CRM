import { Prisma } from "@prisma/client";
import { getContactExportScope } from "@/lib/contact-export-access";
import { CONTACT_EXPORT_SELECT } from "@/lib/contact-export";
import { IMPORT_MAX_BYTES, contactFieldNames, contactIdentity, parseContactFile, validateContact } from "@/lib/contact-import";
import { prisma } from "@/lib/prisma";
import { contactImportIsPreview } from "@/lib/contact-import-mode";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const reply = (body: object, status = 200) => Response.json(body, { status, headers });
const failure = (error: string, status: number) => reply({ errors: [error] }, status);

export async function POST(request: Request) {
  // Writes are permitted only from the CRM itself, not a third-party form.
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (!origin || origin !== new URL(request.url).origin || (fetchSite && fetchSite !== "same-origin")) {
    return failure("Open the import form in the CRM.", 403);
  }
  const scope = await getContactExportScope();
  if (scope.status !== 200) return failure("You don’t have access to import into this account.", scope.status);

  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > IMPORT_MAX_BYTES + 16_384) {
    return failure("Use a file smaller than 1 MB.", 413);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return failure("The contact form could not be read.", 400);
  }
  let rows: NonNullable<ReturnType<typeof validateContact>>[];
  if (form.get("mode") === "single") {
    const contact = validateContact(Object.fromEntries(contactFieldNames.map((name) => [name, form.get(name) ?? ""])));
    if (!contact) return failure("Enter a first and last name and check your email, state, and ZIP.", 422);
    rows = [contact];
  } else if (form.get("mode") === "batch") {
    const file = form.get("file");
    if (!file || typeof file === "string" || !file.size || file.size > IMPORT_MAX_BYTES) {
      return failure("Choose an .xls or .csv file smaller than 1 MB.", 422);
    }
    const result = parseContactFile(file.name, Buffer.from(await file.arrayBuffer()));
    if (result.errors.length) return reply({ errors: result.errors.slice(0, 12), errorCount: result.errors.length }, 422);
    rows = result.rows;
  } else {
    return failure("Choose one contact or a spreadsheet.", 400);
  }

  const inFile = new Set<string>();
  const candidateRows = rows.filter((row) => {
    const key = contactIdentity(row);
    if (inFile.has(key)) return false;
    inFile.add(key);
    return true;
  });
  // Hosted review may share database configuration. Never write there.
  if (contactImportIsPreview()) {
    return reply({ preview: true, ready: candidateRows.length, skipped: rows.length - candidateRows.length });
  }
  const emails = candidateRows.map((row) => row.email).filter(Boolean);
  const withoutEmail = candidateRows.filter((row) => !row.email);

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const account = await tx.organization.findFirst({
          where: { id: scope.organizationId, ...scope.where.organization }, select: { id: true }
        });
        if (!account) return null;

        const existing = await tx.lead.findMany({
          where: { AND: [scope.where, { OR: [
            ...(emails.length ? [{ email: { in: emails, mode: "insensitive" as const } }] : []),
            ...withoutEmail.map(({ firstName, lastName }) => ({
              firstName: { equals: firstName, mode: "insensitive" as const },
              lastName: { equals: lastName, mode: "insensitive" as const },
              OR: [{ email: null }, { email: "" }]
            }))
          ] }] },
          select: CONTACT_EXPORT_SELECT
        });
        const seen = new Set(existing.map(contactIdentity));
        const pending = candidateRows.filter((row) => !seen.has(contactIdentity(row)));
        if (pending.length) {
          await tx.lead.createMany({
            data: pending.map((row) => ({
              organizationId: account.id,
              firstName: row.firstName, lastName: row.lastName,
              email: row.email || null,
              addressLine1: row.addressLine1 || null, addressLine2: row.addressLine2 || null,
              addressCity: row.addressCity || null, addressState: row.addressState || null,
              addressPostalCode: row.addressPostalCode || null,
              assignedAgentId: scope.role === "agent" || scope.role === "owner" ? scope.userId : null,
              distributionStatus: scope.role === "agent" || scope.role === "owner" ? "assigned" : "unassigned",
              source: "Contact import"
              // Not a public intake event: no routing ZIP, notification, or marketing signup.
            }))
          });
        }
        return { added: pending.length, skipped: rows.length - pending.length };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return result ? reply(result, 201) : failure("Your access changed. No contacts were saved.", 403);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") continue;
      return failure("The import couldn’t be saved. No contacts were added.", 500);
    }
  }
  return failure("Another import is in progress. Try again in a moment.", 409);
}
