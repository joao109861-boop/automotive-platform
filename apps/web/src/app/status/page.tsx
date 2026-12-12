import { FoundationDashboard } from "@/components/foundation-dashboard";
import { collectFoundationStatus } from "@/lib/foundation-status";

export const dynamic = "force-dynamic";

export default async function StatusPage() {
  const snapshot = await collectFoundationStatus();
  return <FoundationDashboard snapshot={snapshot} />;
}
