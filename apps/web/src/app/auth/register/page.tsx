import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/register-form";
import { sanitizeNextPath } from "@/lib/format";
import { getServerAuthenticatedSession } from "@/lib/server-identity";

export default async function RegisterPage({
  searchParams
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next, "/app");
  const session = await getServerAuthenticatedSession().catch(() => null);
  if (session?.user?.id) {
    redirect(nextPath);
  }
  return <RegisterForm nextPath={nextPath} />;
}
