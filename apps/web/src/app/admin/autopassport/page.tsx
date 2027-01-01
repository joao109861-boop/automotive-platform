import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function AdminAutoPassportAliasPage() {
  redirect("/app/admin-console?tab=autopassport");
}
