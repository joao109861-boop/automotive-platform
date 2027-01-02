export interface AutoReportAvailability {
  available: boolean;
  eligibilityStatus: string;
  reason: string;
  maskedIdentifier: string | null;
  vehicleLabel: string | null;
  manufactureYear: number | null;
  modelYear: number | null;
  sponsoredBySeller: boolean;
  sponsorshipRemaining: number | null;
  paywallEnabled: boolean;
  priceLabel: string;
  scopeCategories: string[];
  limitationsNotice: string;
  listingId: string | null;
}

export interface AutoReportLibraryItem {
  id: string;
  reportCode: string;
  versionNumber: number;
  accessType: string;
  sponsoredBySeller: boolean;
  status: string;
  cutoffAt: string;
  maskedIdentifier: string;
  vehicleLabel: string;
  manufactureYear: number | null;
  modelYear: number | null;
  listingId: string | null;
  hasNewerEvents: boolean;
  createdAt: string;
}

export interface AutoReportDataset {
  odometerRecords?: Array<{
    readingKm: number;
    rawValue: number | null;
    originalUnit: string;
    recordedAt: string;
    evidenceLevel: string;
    sourceLabel: string;
    rollbackReviewFlagged: boolean;
    reviewNote: string | null;
  }>;
  passages?: Array<{
    passageType: string;
    countryCode: string;
    regionGeneralized: string | null;
    startedAt: string;
    endedAt: string | null;
    endReason: string | null;
    startOdometerKm: number | null;
    endOdometerKm: number | null;
    evidenceLevel: string;
    status: string;
  }>;
  photoHistory?: Array<{
    id: string;
    mediaVersionId: string;
    captureStepCode: string;
    capturedAt: string;
    plateAnonymized: boolean;
    isVirtualEnvironment: boolean;
  }>;
  damages?: Array<{
    id: string;
    componentZone: string;
    damageType: string;
    severity: string;
    status: string;
    notes: string | null;
    observedAt: string;
    isRepaired: boolean;
    beforePhotoHistoryId: string | null;
    afterPhotoHistoryId: string | null;
  }>;
  maintenanceRecords?: Array<{
    title: string;
    category: string;
    performedAt: string;
    odometerKm: number | null;
    evidenceLevel: string;
    notes: string | null;
  }>;
  inspections?: Array<{
    inspectionType: string;
    countryCode: string;
    odometerKm: number | null;
    summary: string;
    evidenceLevel: string;
    performedAt: string;
    measurements?: Array<{
      componentKey: string;
      metricType: string;
      measuredValue: string;
      unit: string;
    }>;
  }>;
  priceHistory?: Array<{
    version: number;
    triggerEvent: string;
    status: string;
    amountMinor: number;
    currencyCode: string;
    countryCode: string;
    effectiveAt: string;
  }>;
  documentsSummary?: Array<{
    documentCategory: string;
    mimeType: string;
    byteSize: number;
    createdAt: string;
  }>;
  coverage?: {
    odometerCount?: number;
    passagesCount?: number;
    photosCount?: number;
    damagesCount?: number;
    maintenanceCount?: number;
    inspectionsCount?: number;
    pricePointsCount?: number;
    documentsCount?: number;
  };
  photoComparisons?: Array<{
    kind: string;
    label: string;
    componentZone: string;
    beforeMediaVersionId: string;
    beforeDate: string;
    afterMediaVersionId: string;
    afterDate: string;
    notes: string | null;
  }>;
  odometerAnalysis?: {
    points: Array<{
      date: string;
      recordedAt: string;
      readingKm: number;
      rawValue: number | null;
      originalUnit: string;
      evidenceLevel: string;
      sourceLabel: string;
      deltaKm: number | null;
      deltaDays: number | null;
      annualizedKmPerYear: number | null;
      divergenceFlag: boolean;
      dropKm: number | null;
      gapFlag: boolean;
      statusLabel: string;
    }>;
    divergences: Array<{
      recordedAt: string;
      previousKm: number | null;
      readingKm: number;
      dropKm: number | null;
      message: string;
    }>;
    gaps: Array<{ fromDate: string; toDate: string; days: number }>;
    hasDivergence: boolean;
    latestKm: number | null;
    estimatedAnnualKm: number;
    estimatedAnnualSource: string;
    notice: string;
  };
  autoTrust?: {
    status: "calculated" | "insufficient_data";
    score: number | null;
    band: "high" | "partial" | "low" | "insufficient";
    formulaVersion: string;
    activeDimensions: number;
    totalDimensions: number;
    dimensions: Array<{
      key: string;
      label: string;
      weight: number;
      subscore: number;
      hasData: boolean;
      explanation: string;
    }>;
    disclaimer: string;
  };
  costForecast?: {
    estimable: boolean;
    currencyCode: string;
    annualKmUsed: number;
    annualKmSource: string;
    missingInputs: string[];
    horizons: Record<
      string,
      {
        months: number;
        projectedKm: number;
        totalLowMinor: number;
        totalCentralMinor: number;
        totalHighMinor: number;
        items: Array<{
          key: string;
          label: string;
          lowMinor: number;
          centralMinor: number;
          highMinor: number;
          quantity: number;
          urgency: string;
          confidence: string;
          basis: string;
        }>;
      }
    >;
    disclaimer: string;
  };
  priceAnalysis?: {
    currencyCode: string;
    series: Array<{
      date: string;
      amountMinor: number;
      triggerEvent: string;
      status: string;
      version: number;
    }>;
    initialAmountMinor: number | null;
    currentAmountMinor: number | null;
    deltaMinor: number | null;
    deltaPct: number | null;
    listingDurationDays: number | null;
    marketComparison: {
      sampleSize: number;
      currencyCode: string;
      minMinor: number | null;
      medianMinor: number | null;
      avgMinor: number | null;
      maxMinor: number | null;
      methodology: string;
    };
  };
  negotiationContext?: {
    currencyCode: string;
    askingPriceMinor: number | null;
    marketReferenceMinor: number | null;
    estimatedMaintenance12mMinor: number | null;
    additionalExpensesMinor: number | null;
    suggestedQuestions: string[];
    disclaimer: string;
  };
}

export interface AutoReportDetail {
  id: string;
  reportCode: string;
  authenticityToken: string;
  versionNumber: number;
  pipelineVersion: string;
  accessType: string;
  sponsoredBySeller: boolean;
  status: string;
  cutoffAt: string;
  maskedIdentifier: string;
  vehicleSummary: {
    vehicleId?: string;
    vehicleLabel?: string;
    manufactureYear?: number | null;
    modelYear?: number | null;
    originMarketCode?: string | null;
    saleCountryCode?: string | null;
    steeringPosition?: string | null;
    steeringConversionStatus?: string | null;
    exteriorColor?: string | null;
    interiorColor?: string | null;
    maskedIdentifier?: string;
  };
  dataset: AutoReportDataset;
  hasNewerEvents: boolean;
  newerEventsCount: number;
  pdfAvailable: boolean;
  disclaimer: string;
  createdAt: string;
}

export interface AutoReportAuthenticity {
  valid: boolean;
  reportCode: string | null;
  cutoffAt: string | null;
  maskedIdentifier: string | null;
  pipelineVersion: string | null;
  status: string | null;
  notice: string;
}
