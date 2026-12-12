import { RegisterForm } from "@/components/auth/register-form";
import { sanitizeNextPath } from "@/lib/format";

export default async function RegisterPage({
  searchParams
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next, "/app");
  return <RegisterForm nextPath={nextPath} />;
}
