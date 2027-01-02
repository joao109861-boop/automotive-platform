"""Gerador determinístico de PDF A4 do AutoReport usando fpdf2 (pure-Python)."""

from __future__ import annotations

from io import BytesIO
from typing import Any

from fpdf import FPDF
from PIL import Image

_LATIN1_REPLACEMENTS: dict[str, str] = {
    "—": "-",
    "–": "-",
    "•": "*",
    "·": "|",
    "→": "->",
    "←": "<-",
    "≥": ">=",
    "≤": "<=",
    "€": "EUR",
    "“": '"',
    "”": '"',
    "‘": "'",
    "’": "'",
    "…": "...",
    "\u00a0": " ",
}


def _pdf_text(value: Any) -> str:
    text = "" if value is None else str(value)
    for src, dst in _LATIN1_REPLACEMENTS.items():
        text = text.replace(src, dst)
    return text.encode("latin-1", "replace").decode("latin-1")


def _format_minor_currency(amount_minor: int | None, currency: str) -> str:
    if amount_minor is None:
        return "-"
    if currency == "PYG":
        return f"Gs {amount_minor:,}".replace(",", ".")
    val = amount_minor / 100.0
    formatted = f"{val:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    symbol = "R$" if currency == "BRL" else "US$"
    return f"{symbol} {formatted}"


def _prepare_jpeg_bytes(raw_bytes: bytes, max_width: int = 720) -> BytesIO | None:
    try:
        with Image.open(BytesIO(raw_bytes)) as img:
            rgb = img.convert("RGB")
            if rgb.width > max_width:
                ratio = max_width / float(rgb.width)
                rgb = rgb.resize((max_width, max(1, int(rgb.height * ratio))))
            out = BytesIO()
            rgb.save(out, format="JPEG", quality=80)
            out.seek(0)
            return out
    except Exception:
        return None


class _AutoReportPDF(FPDF):
    def __init__(
        self,
        *,
        report_code: str,
        cutoff_at: str,
        masked_identifier: str,
        authenticity_token: str,
        sponsored: bool,
    ) -> None:
        super().__init__(orientation="P", unit="mm", format="A4")
        self.report_code = report_code
        self.cutoff_at = cutoff_at
        self.masked_identifier = masked_identifier
        self.authenticity_token = authenticity_token
        self.sponsored = sponsored
        self.alias_nb_pages()
        self.set_auto_page_break(auto=True, margin=18)

    def header(self) -> None:
        self.set_fill_color(20, 22, 25)
        self.rect(0, 0, 210, 20, style="F")
        self.set_fill_color(249, 115, 22)
        self.rect(0, 20, 210, 1.5, style="F")

        self.set_xy(12, 4.5)
        self.set_text_color(255, 255, 255)
        self.set_font("Helvetica", "B", 13)
        self.cell(90, 6, _pdf_text("AutoPlatform | AutoReport"), align="L")

        self.set_font("Helvetica", "", 8)
        self.set_text_color(220, 224, 230)
        self.cell(
            96,
            6,
            _pdf_text(f"ID: {self.report_code}  |  Corte: {self.cutoff_at[:10]}"),
            align="R",
            new_x="LMARGIN",
            new_y="NEXT",
        )
        self.set_x(12)
        sub_right = f"VIN/Chassi: {self.masked_identifier}"
        if self.sponsored:
            sub_right += "  |  Oferecido pelo vendedor"
        self.cell(186, 5, _pdf_text(sub_right), align="L")
        self.ln(14)

    def footer(self) -> None:
        self.set_y(-14)
        self.set_draw_color(200, 204, 210)
        self.line(12, self.get_y(), 198, self.get_y())
        self.set_y(-12)
        self.set_font("Helvetica", "", 7)
        self.set_text_color(100, 108, 118)
        self.cell(
            125,
            4,
            _pdf_text(
                f"Autenticidade: {self.authenticity_token} | "
                "Nao substitui inspecao fisica presencial."
            ),
            align="L",
        )
        self.cell(61, 4, _pdf_text(f"Pagina {self.page_no()} / {{nb}}"), align="R")

    def section_title(self, title: str) -> None:
        self.ln(3)
        self.set_fill_color(244, 245, 247)
        self.set_text_color(20, 22, 25)
        self.set_font("Helvetica", "B", 10.5)
        self.set_draw_color(249, 115, 22)
        y = self.get_y()
        self.rect(12, y, 1.8, 7, style="F")
        self.set_x(15)
        self.cell(183, 7, _pdf_text(title), fill=True, new_x="LMARGIN", new_y="NEXT")
        self.ln(1.5)

    def kv_row(self, label: str, value: Any) -> None:
        self.set_font("Helvetica", "B", 8.5)
        self.set_text_color(65, 70, 79)
        self.cell(52, 5.5, _pdf_text(label), align="L")
        self.set_font("Helvetica", "", 8.5)
        self.set_text_color(25, 28, 33)
        self.multi_cell(134, 5.5, _pdf_text(value if value not in (None, "") else "-"))


def build_autoreport_pdf(
    *,
    report_code: str,
    authenticity_token: str,
    cutoff_at: str,
    masked_identifier: str,
    vehicle_summary: dict[str, Any],
    dataset: dict[str, Any],
    sponsored_by_seller: bool,
    photo_bytes_map: dict[str, bytes] | None = None,
) -> bytes:
    """Constrói PDF A4 versionado a partir exclusivamente do dataset congelado."""
    pdf = _AutoReportPDF(
        report_code=report_code,
        cutoff_at=cutoff_at,
        masked_identifier=masked_identifier,
        authenticity_token=authenticity_token,
        sponsored=sponsored_by_seller,
    )
    pdf.set_margins(12, 26, 12)
    pdf.add_page()

    # 1. Identificação do veículo
    pdf.section_title("1. Identificacao Tecnica e Resumo")
    pdf.kv_row("Veiculo:", vehicle_summary.get("vehicleLabel") or "Veiculo cadastrado")
    pdf.kv_row("VIN / Chassi (mascarado):", masked_identifier)
    mfg = vehicle_summary.get("manufactureYear") or "-"
    mdl = vehicle_summary.get("modelYear") or "-"
    pdf.kv_row("Ano fabricacao / modelo:", f"{mfg} / {mdl}")
    pdf.kv_row("Mercado origem / venda:", (
        f"{vehicle_summary.get('originMarketCode') or '-'} / "
        f"{vehicle_summary.get('saleCountryCode') or '-'}"
    ))
    pdf.kv_row("Cor externa / interna:", (
        f"{vehicle_summary.get('exteriorColor') or '-'} / "
        f"{vehicle_summary.get('interiorColor') or '-'}"
    ))
    pdf.kv_row("Direcao / conversao:", (
        f"{vehicle_summary.get('steeringPosition') or '-'} "
        f"({vehicle_summary.get('steeringConversionStatus') or 'original'})"
    ))
    if sponsored_by_seller:
        pdf.kv_row(
            "Modalidade de acesso:",
            "Oferecido pelo vendedor (conteudo tecnico independente e inalterado)",
        )
    else:
        pdf.kv_row("Modalidade de acesso:", "Consulta individual AutoReport")

    cov = dataset.get("coverage") or {}
    pdf.kv_row(
        "Cobertura do registro:",
        (
            f"{cov.get('odometerCount', 0)} leituras km | "
            f"{cov.get('passagesCount', 0)} passagens | "
            f"{cov.get('photosCount', 0)} fotos anonimizadas | "
            f"{cov.get('damagesCount', 0)} avarias/reparos | "
            f"{cov.get('maintenanceCount', 0)} manutencoes | "
            f"{cov.get('inspectionsCount', 0)} inspecoes | "
            f"{cov.get('documentsCount', 0)} comprovantes anexados"
        ),
    )

    # 2. Odômetro
    pdf.section_title("2. Historico de Quilometragem")
    odos = dataset.get("odometerRecords") or []
    if not odos:
        pdf.set_font("Helvetica", "I", 8.5)
        pdf.set_text_color(100, 108, 118)
        pdf.cell(186, 6, _pdf_text("Sem leituras de odometro registradas ate a data de corte."))
        pdf.ln(6)
    else:
        pdf.set_font("Helvetica", "B", 8)
        pdf.set_fill_color(235, 237, 240)
        pdf.set_text_color(25, 28, 33)
        pdf.cell(32, 6, _pdf_text("Data"), border=1, fill=True)
        pdf.cell(30, 6, _pdf_text("Leitura (km)"), border=1, fill=True)
        pdf.cell(30, 6, _pdf_text("Evidencia"), border=1, fill=True)
        pdf.cell(52, 6, _pdf_text("Fonte"), border=1, fill=True)
        pdf.cell(42, 6, _pdf_text("Observacao"), border=1, fill=True, new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", "", 7.8)
        for row in odos:
            flag_txt = "Revisar divergencia" if row.get("rollbackReviewFlagged") else "Regular"
            pdf.cell(32, 5.5, _pdf_text(str(row.get("recordedAt") or "")[:10]), border=1)
            km_str = f"{int(row.get('readingKm') or 0):,}".replace(",", ".")
            pdf.cell(30, 5.5, _pdf_text(km_str), border=1)
            pdf.cell(30, 5.5, _pdf_text(row.get("evidenceLevel") or "-"), border=1)
            pdf.cell(52, 5.5, _pdf_text(str(row.get("sourceLabel") or "-")[:28]), border=1)
            pdf.cell(42, 5.5, _pdf_text(flag_txt), border=1, new_x="LMARGIN", new_y="NEXT")

    # 3. Passagens comerciais (sem nomes/PII)
    pdf.section_title("3. Passagens Comerciais e Anuncios (Anonimizados)")
    passages = dataset.get("passages") or []
    if not passages:
        pdf.set_font("Helvetica", "I", 8.5)
        pdf.set_text_color(100, 108, 118)
        pdf.cell(186, 6, _pdf_text("Sem passagens comerciais registradas."))
        pdf.ln(6)
    else:
        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(25, 28, 33)
        for p in passages:
            start = str(p.get("startedAt") or "")[:10]
            end = str(p.get("endedAt") or "Ativo")[:10]
            region = p.get("regionGeneralized") or p.get("countryCode") or "-"
            line = (
                f"* {p.get('passageType')} | {start} -> {end} | "
                f"Regiao: {region} | Evidencia: {p.get('evidenceLevel')} | "
                f"Status: {p.get('status')}"
            )
            pdf.multi_cell(186, 5, _pdf_text(line))

    # 4. Avarias e reparos (incluindo Reparado Sim/Não e Antes/Depois)
    pdf.section_title("4. Avarias e Reparos Registrados")
    damages = dataset.get("damages") or []
    if not damages:
        pdf.set_font("Helvetica", "I", 8.5)
        pdf.set_text_color(100, 108, 118)
        pdf.cell(186, 6, _pdf_text("Sem avarias ou reparos registrados ate a data de corte."))
        pdf.ln(6)
    else:
        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(25, 28, 33)
        for d in damages:
            repaired_label = "Reparado (Antes/Depois)" if d.get("isRepaired") else "Nao reparado"
            notes = d.get("notes") or "Sem notas adicionais"
            line = (
                f"* [{repaired_label}] {d.get('damageType')} | "
                f"Zona: {d.get('componentZone')} | "
                f"Data: {str(d.get('observedAt') or '')[:10]} | {notes}"
            )
            pdf.multi_cell(186, 5, _pdf_text(line))

    # 5. Fotos publicas anonimizadas
    photos = dataset.get("photoHistory") or []
    if photos:
        pdf.section_title("5. Registro Fotografico Anonimizado")
        pdf.set_font("Helvetica", "", 7.5)
        pdf.set_text_color(80, 86, 95)
        pdf.multi_cell(
            186,
            4.5,
            _pdf_text(
                "Somente copias publicas aprovadas e anonimizadas. "
                "Originais privados nunca sao incluidos no PDF."
            ),
        )
        pdf.ln(2)
        col = 0
        start_x = 12
        img_w = 58
        img_h = 40
        gap = 6
        for ph in photos[:9]:
            ver_id = str(ph.get("mediaVersionId") or "")
            raw = (photo_bytes_map or {}).get(ver_id)
            jpeg_io = _prepare_jpeg_bytes(raw) if raw else None
            if jpeg_io is None:
                continue
            if pdf.get_y() + img_h + 10 > 276:
                pdf.add_page()
                col = 0
            x = start_x + col * (img_w + gap)
            y = pdf.get_y()
            pdf.image(jpeg_io, x=x, y=y, w=img_w, h=img_h)
            pdf.set_xy(x, y + img_h + 0.5)
            caption = f"{ph.get('captureStepCode')} ({str(ph.get('capturedAt') or '')[:10]})"
            pdf.cell(img_w, 4, _pdf_text(caption), align="C")
            col += 1
            if col == 3:
                col = 0
                pdf.set_xy(start_x, y + img_h + 7)
            else:
                pdf.set_xy(start_x, y)
        if col != 0:
            pdf.ln(img_h + 7)

    # 6. Manutenções & Documentos anexados
    pdf.section_title("6. Manutencoes, Revisoes e Comprovantes")
    maints = dataset.get("maintenanceRecords") or []
    docs = dataset.get("documentsSummary") or []
    if not maints and not docs:
        pdf.set_font("Helvetica", "I", 8.5)
        pdf.set_text_color(100, 108, 118)
        pdf.cell(186, 6, _pdf_text("Sem registros de manutencao ou comprovantes anexados."))
        pdf.ln(6)
    else:
        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(25, 28, 33)
        for m in maints:
            line = (
                f"* {str(m.get('performedAt') or '')[:10]} | {m.get('title')} | "
                f"km: {m.get('odometerKm') or '-'} | Evidencia: {m.get('evidenceLevel')}"
            )
            pdf.multi_cell(186, 5, _pdf_text(line))
        if docs:
            pdf.ln(1)
            pdf.set_font("Helvetica", "B", 8)
            pdf.cell(
                186,
                5,
                _pdf_text("Documentos anexados (referencias anonimizadas):"),
                new_x="LMARGIN",
                new_y="NEXT",
            )
            pdf.set_font("Helvetica", "", 8)
            for doc in docs:
                pdf.multi_cell(
                    186,
                    4.8,
                    _pdf_text(
                        f"* {doc.get('documentCategory')} | "
                        f"{str(doc.get('createdAt') or '')[:10]} | {doc.get('mimeType')}"
                    ),
                )

    # 7. Inspeções técnicas e medições
    pdf.section_title("7. Inspecoes Tecnicas e Medicoes")
    insps = dataset.get("inspections") or []
    if not insps:
        pdf.set_font("Helvetica", "I", 8.5)
        pdf.set_text_color(100, 108, 118)
        pdf.cell(186, 6, _pdf_text("Sem inspecoes tecnicas registradas ate a data de corte."))
        pdf.ln(6)
    else:
        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(25, 28, 33)
        for insp in insps:
            pdf.multi_cell(
                186,
                5,
                _pdf_text(
                    f"* {str(insp.get('performedAt') or '')[:10]} | {insp.get('inspectionType')} "
                    f"| km: {insp.get('odometerKm') or '-'} | {insp.get('summary')}"
                ),
            )
            for meas in insp.get("measurements") or []:
                pdf.multi_cell(
                    186,
                    4.5,
                    _pdf_text(
                        f"   - {meas.get('componentKey')}: "
                        f"{meas.get('measuredValue')} {meas.get('unit')}"
                    ),
                )

    # 8. Histórico de preços
    pdf.section_title("8. Historico de Precos Anunciados")
    prices = dataset.get("priceHistory") or []
    if not prices:
        pdf.set_font("Helvetica", "I", 8.5)
        pdf.set_text_color(100, 108, 118)
        pdf.cell(186, 6, _pdf_text("Sem historico de precos registrados."))
        pdf.ln(6)
    else:
        pdf.set_font("Helvetica", "", 8)
        pdf.set_text_color(25, 28, 33)
        for pr in prices:
            val_str = _format_minor_currency(
                pr.get("amountMinor"), str(pr.get("currencyCode") or "BRL")
            )
            pdf.multi_cell(
                186,
                5,
                _pdf_text(
                    f"* {str(pr.get('effectiveAt') or '')[:10]} | {val_str} "
                    f"({pr.get('triggerEvent')}) | Status: {pr.get('status')}"
                ),
            )

    # 9. AutoTrust Score, Previsao de Gastos & Negociacao (Fase 5)
    trust = dataset.get("autoTrust") or {}
    if trust:
        pdf.section_title("9. AutoTrust Score (Transparencia Informacional)")
        if trust.get("status") == "calculated" and trust.get("score") is not None:
            pdf.kv_row(
                "Indice AutoTrust:",
                f"{trust.get('score')}/100 ({trust.get('band')}) - "
                f"formula {trust.get('formulaVersion')}",
            )
        else:
            pdf.kv_row("Indice AutoTrust:", "Dados insuficientes para nota numerica")
        for dim in trust.get("dimensions") or []:
            pdf.kv_row(
                f"{dim.get('label')} ({dim.get('weight')}%):",
                f"{dim.get('subscore')}/100 - {dim.get('explanation')}",
            )

    forecast = dataset.get("costForecast") or {}
    if forecast:
        pdf.section_title("10. Previsao de Gastos Pos-Compra (12 meses)")
        cur_code = str(forecast.get("currencyCode") or "BRL")
        h12 = ((forecast.get("horizons") or {}).get("12")) or None
        if forecast.get("estimable") and h12:
            pdf.kv_row(
                "Total estimado (12m):",
                (
                    f"Central {_format_minor_currency(h12.get('totalCentralMinor'), cur_code)} "
                    f"(faixa {_format_minor_currency(h12.get('totalLowMinor'), cur_code)} "
                    f"a {_format_minor_currency(h12.get('totalHighMinor'), cur_code)})"
                ),
            )
            pdf.set_font("Helvetica", "", 8)
            pdf.set_text_color(25, 28, 33)
            for item in h12.get("items") or []:
                pdf.multi_cell(
                    186,
                    4.6,
                    _pdf_text(
                        f"* {item.get('label')}: "
                        f"{_format_minor_currency(item.get('centralMinor'), cur_code)} "
                        f"(urgencia: {item.get('urgency')}, confianca: {item.get('confidence')})"
                    ),
                )
        else:
            pdf.kv_row(
                "Status:",
                "Nao foi possivel estimar (faltam dados: "
                + ", ".join(forecast.get("missingInputs") or ["odometro"])
                + ")",
            )

    neg = dataset.get("negotiationContext") or {}
    price_an = dataset.get("priceAnalysis") or {}
    market_comp = (price_an.get("marketComparison") or {}) if price_an else {}
    if neg or market_comp:
        pdf.section_title("11. Comparativo de Mercado e Simulacao Referencial")
        cur_code = str(neg.get("currencyCode") or price_an.get("currencyCode") or "BRL")
        if market_comp.get("sampleSize", 0) > 0:
            pdf.kv_row(
                "Amostra comparavel:",
                (
                    f"{market_comp.get('sampleSize')} anuncio(s) | "
                    f"Min {_format_minor_currency(market_comp.get('minMinor'), cur_code)} | "
                    f"Mediana {_format_minor_currency(market_comp.get('medianMinor'), cur_code)} | "
                    f"Max {_format_minor_currency(market_comp.get('maxMinor'), cur_code)}"
                ),
            )
        else:
            pdf.kv_row("Amostra comparavel:", "Sem anuncios comparaveis suficientes.")
        pdf.kv_row(
            "Simulacao padrao:",
            "Simulacao referencial - nao altera o historico nem constitui proposta.",
        )

    # 12. Metodologia e limitações
    pdf.section_title("12. Metodologia, Privacidade e Limitacoes")
    pdf.set_font("Helvetica", "", 7.8)
    pdf.set_text_color(60, 66, 74)
    pdf.multi_cell(
        186,
        4.6,
        _pdf_text(
            "Este documento e gerado a partir de snapshot congelado (pipeline autoreport-v2.0) "
            "na data de corte indicada acima. Dados pessoais de vendedores ou proprietarios "
            "anteriores, placas integrais e fotos originais privadas sao omitidos para protecao "
            "de privacidade (LGPD / Paraguai). O AutoReport nao substitui inspecao mecanica, "
            "estrutural ou documental presencial. Copias PDF baixadas podem circular fora do "
            "controle da plataforma."
        ),
    )

    return bytes(pdf.output())
