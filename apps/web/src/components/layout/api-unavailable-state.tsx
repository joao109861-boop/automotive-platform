"use client";

import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function ApiUnavailableState({
  status,
  area
}: {
  status: number;
  area: string;
}) {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 sm:px-6" data-testid="api-unavailable-state">
      <Card className="border-amber-500/40 bg-[#1C1F23]">
        <CardHeader className="space-y-2">
          <Badge variant="warning" className="w-fit">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            {area} · HTTP {status || 503}
          </Badge>
          <CardTitle className="text-xl text-[#F4F5F7]">
            Serviço temporariamente indisponível
          </CardTitle>
          <CardDescription className="text-sm text-[#969DA6]">
            Sua sessão continua ativa, mas a API retornou um erro temporário (HTTP{" "}
            {status || 503}). Tente novamente em instantes.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="primary"
            iconLeft={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => window.location.reload()}
            data-testid="api-unavailable-retry-btn"
          >
            Tentar novamente
          </Button>
          <Link
            href="/"
            className="inline-flex h-10 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-4 text-sm font-medium text-[#F4F5F7] hover:border-[#FF9140]"
          >
            Voltar ao início
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
