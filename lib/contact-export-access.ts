import { auth } from "@/auth";
import { contactExportWhere } from "@/lib/contact-export";
import { prisma } from "@/lib/prisma";

export async function getContactExportScope() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { status: 401 as const };

  const selectedOrganization = session.user.organizationId;
  const account = await prisma.membership.findFirst({
    where: {
      userId,
      ...(selectedOrganization ? { organizationId: selectedOrganization } : {})
    },
    orderBy: { createdAt: "asc" },
    select: { organizationId: true, role: true, organization: { select: { plan: true, status: true } } }
  });
  const where = account ? contactExportWhere(userId, account) : null;
  if (!where || !account) return { status: 403 as const };
  return { status: 200 as const, organizationId: account.organizationId, role: account.role, userId, where };
}
