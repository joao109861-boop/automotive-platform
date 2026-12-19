import { describe, expect, it } from "vitest";
import {
  buildCommercialSheetsPdfBlob,
  DEFAULT_SHEET_OPTIONS,
  generateQrPngDataUrl,
  generateQrSvgString
} from "../src/components/qr-sellers/qr-code-utils";
import type { SheetDataItem } from "../src/components/qr-sellers/types";

const SAMPLE_SHEET_ITEM: SheetDataItem = {
  listingId: "lst-001",
  publicId: "AF-7K9P2M4Q",
  publicPath: "/v/AF-7K9P2M4Q",
  qrTargetPath: "/v/AF-7K9P2M4Q?src=qr_vehicle&st=st_abc123",
  title: "Toyota Corolla Altis Hybrid 2023",
  makeName: "Toyota",
  modelName: "Corolla",
  trimName: "Altis Hybrid",
  manufactureYear: 2023,
  modelYear: 2023,
  odometerKm: 18500,
  fuelType: "hybrid",
  transmissionType: "ecvt",
  powerHp: 122,
  amountMinor: 15490000,
  currencyCode: "BRL",
  stockCode: "PM-101",
  organizationName: "Prime Motors",
  organizationLogoUrl: null,
  branchName: "Matriz Paulista",
  responsibleSellerName: "Carlos Mendes",
  responsibleSellerPhone: "+5511988887777",
  coverImageUrl: null,
  sheetGeneratedAt: null,
  sheetGeneratedCount: 0,
  callToActionPt: "Escaneie o QR Code e conheça todos os detalhes deste veículo.",
  callToActionEs: "Escanea el código QR y conoce todos los detalles de este vehículo."
};

describe("QR Code & Commercial Sheets generation", () => {
  it("generates local QR Code PNG DataURL and SVG without paid external services", async () => {
    const url = "https://autofacil.local/v/AF-7K9P2M4Q?src=qr_vehicle&st=st_abc123";
    const pngDataUrl = await generateQrPngDataUrl(url, 240);
    expect(pngDataUrl.startsWith("data:image/png;base64,")).toBe(true);

    const svg = await generateQrSvgString(url);
    expect(svg).toContain("<svg");
    expect(svg).toContain("</svg>");
  });

  it("generates PDF sheets for Model A (A4), B (A5), C (100x100), D (standalone) and consolidated batch", async () => {
    const formats = ["sheet_a4", "sheet_a5", "label_100x100", "standalone"] as const;
    for (const format of formats) {
      const blob = await buildCommercialSheetsPdfBlob(
        [SAMPLE_SHEET_ITEM],
        { ...DEFAULT_SHEET_OPTIONS, format },
        "https://autofacil.local"
      );
      expect(blob.size).toBeGreaterThan(1000);
    }

    const batchBlob = await buildCommercialSheetsPdfBlob(
      [
        SAMPLE_SHEET_ITEM,
        {
          ...SAMPLE_SHEET_ITEM,
          listingId: "lst-002",
          publicId: "AF-8M3N5R9T",
          title: "Toyota Corolla XEi 2023"
        }
      ],
      { ...DEFAULT_SHEET_OPTIONS, format: "sheet_a4", showPrice: false, showSellerName: false },
      "https://autofacil.local"
    );
    expect(batchBlob.size).toBeGreaterThan(1500);
  });
});
