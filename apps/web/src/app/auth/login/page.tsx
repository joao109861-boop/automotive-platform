import { LoginForm } from "@/components/auth/login-form";
import { sanitizeNextPath } from "@/lib/format";

export default async function LoginPage({
  searchParams
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next, "/app");
  return <LoginForm nextPath={nextPath} />;
}
