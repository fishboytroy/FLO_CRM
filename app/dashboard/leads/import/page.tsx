import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { getContactExportScope } from "@/lib/contact-export-access";
import { contactImportIsPreview } from "@/lib/contact-import-mode";
import { ContactImportForm } from "./form";

export const dynamic = "force-dynamic";

export default async function ImportContactsPage() {
  const scope = await getContactExportScope();
  if (scope.status !== 200) redirect("/dashboard/leads");
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/dashboard/leads" className="inline-flex min-h-11 items-center text-sm font-semibold text-aqua-100">← Contacts and opportunities</Link>
      <div>
        <h2 className="text-2xl font-bold text-white sm:text-3xl">Import Contacts</h2>
        <p className="mt-2 text-slate-300">Add contacts to this account. Their mailing ZIP won’t change lead routing.</p>
      </div>
      <Card className="p-4 sm:p-6">
        <ContactImportForm preview={contactImportIsPreview()} />
      </Card>
    </div>
  );
}
