import {
  CatalogExplorer,
  type CatalogConfigurationSummary
} from "@/components/catalog/catalog-explorer";
import { getApiBaseUrl } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function CatalogPage() {
  const apiBase = getApiBaseUrl();
  let configurations: CatalogConfigurationSummary[] = [];
  let markets: Array<{ code: string; name: string }> = [];

  try {
    const [cfgRes, mktRes] = await Promise.all([
      fetch(`${apiBase}/api/v1/catalog/configurations`, { cache: "no-store" }),
      fetch(`${apiBase}/api/v1/catalog/markets`, { cache: "no-store" })
    ]);
    if (cfgRes.ok) configurations = (await cfgRes.json()) as CatalogConfigurationSummary[];
    if (mktRes.ok) markets = (await mktRes.json()) as Array<{ code: string; name: string }>;
  } catch {
    configurations = [];
    markets = [];
  }

  return <CatalogExplorer initialConfigurations={configurations} markets={markets} />;
}
