export interface WebOptimizationSpec {
  readonly preset: "gallery_webp" | "thumbnail_webp" | "showroom_webp";
  readonly maxWidthPx: number;
  readonly maxHeightPx: number;
  readonly quality: number;
  readonly stripMetadata: true;
}

export const AUTOSTUDIO_WEB_PRESETS: Record<WebOptimizationSpec["preset"], WebOptimizationSpec> = {
  gallery_webp: {
    preset: "gallery_webp",
    maxWidthPx: 1920,
    maxHeightPx: 1440,
    quality: 86,
    stripMetadata: true
  },
  thumbnail_webp: {
    preset: "thumbnail_webp",
    maxWidthPx: 640,
    maxHeightPx: 480,
    quality: 82,
    stripMetadata: true
  },
  showroom_webp: {
    preset: "showroom_webp",
    maxWidthPx: 1920,
    maxHeightPx: 1440,
    quality: 90,
    stripMetadata: true
  }
};

export function getMediaWorkerNodeStatus() {
  return {
    service: "media-worker-node",
    status: "operational-spec-ready",
    targetStage: "etapa-05",
    presets: Object.keys(AUTOSTUDIO_WEB_PRESETS)
  } as const;
}
