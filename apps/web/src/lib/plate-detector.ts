"use client";

import {
  clamp01,
  rankPlateCandidateScore,
  type NormalizedBBox
} from "@automotive-platform/validation";

export type { NormalizedBBox };

export interface PlateDetectionOutput {
  detected: boolean;
  bbox: NormalizedBBox | null;
  confidence: number;
  durationMs: number;
}

const MODEL_URL = "/models/yolo-v9-t-384-license-plates-end2end.onnx";
const ORT_WASM_PATH = "/ort/";
const MODEL_INPUT_SIZE = 384;
const CONFIDENCE_THRESHOLD = 0.25;

// Usa o build "wasm" (CPU) que depende apenas de ort-wasm-simd-threaded.wasm servido em /ort/.
// O build padrão ("onnxruntime-web") exige a variante JSEP/WebGPU (.jsep.wasm), que não é servida.
type OrtModule = typeof import("onnxruntime-web/wasm");
type OrtSession = import("onnxruntime-web/wasm").InferenceSession;

let ortModulePromise: Promise<OrtModule> | null = null;
let sessionPromise: Promise<OrtSession> | null = null;

async function getOrtAndSession(): Promise<{ ort: OrtModule; session: OrtSession }> {
  if (!ortModulePromise) {
    ortModulePromise = import("onnxruntime-web/wasm")
      .then((mod) => {
        mod.env.wasm.wasmPaths = ORT_WASM_PATH;
        mod.env.wasm.numThreads = 1;
        return mod;
      })
      .catch((err: unknown) => {
        ortModulePromise = null;
        throw err;
      });
  }
  const ort = await ortModulePromise;

  if (!sessionPromise) {
    sessionPromise = ort.InferenceSession.create(MODEL_URL, {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all"
    }).catch((err: unknown) => {
      sessionPromise = null;
      throw err;
    });
  }
  const session = await sessionPromise;
  return { ort, session };
}

async function loadImageSource(
  input: File | Blob | HTMLImageElement | string
): Promise<{ drawable: HTMLImageElement | ImageBitmap; width: number; height: number; cleanup?: () => void }> {
  if (typeof HTMLImageElement !== "undefined" && input instanceof HTMLImageElement) {
    if (!input.complete) {
      await new Promise<void>((resolve, reject) => {
        input.onload = () => resolve();
        input.onerror = () => reject(new Error("Falha ao carregar imagem para detecção."));
      });
    }
    return {
      drawable: input,
      width: input.naturalWidth || input.width,
      height: input.naturalHeight || input.height
    };
  }

  if (typeof input === "string") {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Falha ao carregar URL da imagem."));
      img.src = input;
    });
    return {
      drawable: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height
    };
  }

  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(input);
    return {
      drawable: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close()
    };
  }

  if (!(input instanceof Blob)) {
    throw new Error("Formato de entrada de imagem não suportado.");
  }

  const objectUrl = URL.createObjectURL(input);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Falha ao decodificar arquivo de imagem."));
    };
    img.src = objectUrl;
  });
  return {
    drawable: img,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    cleanup: () => URL.revokeObjectURL(objectUrl)
  };
}

/**
 * Executa detecção local de placas automotivas com YOLOv9-T ONNX no navegador.
 * Nenhuma foto é enviada para APIs externas (100% gratuito e compatível com LGPD/Paraguai).
 */
export async function detectLicensePlateInBrowser(
  input: File | Blob | HTMLImageElement | string
): Promise<PlateDetectionOutput> {
  const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  const source = await loadImageSource(input);

  try {
    const { width: origW, height: origH, drawable } = source;
    if (origW <= 0 || origH <= 0) {
      return { detected: false, bbox: null, confidence: 0, durationMs: 0 };
    }

    const canvas = document.createElement("canvas");
    canvas.width = MODEL_INPUT_SIZE;
    canvas.height = MODEL_INPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { detected: false, bbox: null, confidence: 0, durationMs: 0 };
    }

    // Exact YOLOv9 letterbox padding with RGB (114, 114, 114)
    ctx.fillStyle = "rgb(114, 114, 114)";
    ctx.fillRect(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);

    const ratio = Math.min(MODEL_INPUT_SIZE / origH, MODEL_INPUT_SIZE / origW);
    const newUnpadW = Math.round(origW * ratio);
    const newUnpadH = Math.round(origH * ratio);
    const dw = (MODEL_INPUT_SIZE - newUnpadW) / 2;
    const dh = (MODEL_INPUT_SIZE - newUnpadH) / 2;

    ctx.drawImage(drawable, dw, dh, newUnpadW, newUnpadH);
    const imageData = ctx.getImageData(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE).data;

    // Convert RGBA HWC -> RGB NCHW normalized [0..1]
    const area = MODEL_INPUT_SIZE * MODEL_INPUT_SIZE;
    const floatData = new Float32Array(3 * area);
    for (let i = 0; i < area; i++) {
      const p = i * 4;
      floatData[i] = (imageData[p] ?? 0) / 255.0;
      floatData[area + i] = (imageData[p + 1] ?? 0) / 255.0;
      floatData[2 * area + i] = (imageData[p + 2] ?? 0) / 255.0;
    }

    const { ort, session } = await getOrtAndSession();
    const inputName = session.inputNames[0];
    const outputName = session.outputNames[0];
    if (!inputName || !outputName) {
      return { detected: false, bbox: null, confidence: 0, durationMs: 0 };
    }

    const tensor = new ort.Tensor("float32", floatData, [1, 3, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE]);
    const results = await session.run({ [inputName]: tensor });
    const output = results[outputName];
    if (!output) {
      return { detected: false, bbox: null, confidence: 0, durationMs: 0 };
    }

    const raw = output.data as Float32Array;
    const stride = 7; // [batch_id, x1, y1, x2, y2, class_id, score]
    const rowCount = Math.floor(raw.length / stride);

    let bestRank = 0;
    let bestScore = 0;
    let bestBox: [number, number, number, number] | null = null;

    for (let r = 0; r < rowCount; r++) {
      const base = r * stride;
      const score = raw[base + 6] ?? 0;
      if (score < CONFIDENCE_THRESHOLD) continue;
      const bx1 = raw[base + 1] ?? 0;
      const by1 = raw[base + 2] ?? 0;
      const bx2 = raw[base + 3] ?? 0;
      const by2 = raw[base + 4] ?? 0;
      const normX1 = clamp01(((bx1 - dw) / ratio) / origW);
      const normY1 = clamp01(((by1 - dh) / ratio) / origH);
      const normX2 = clamp01(((bx2 - dw) / ratio) / origW);
      const normY2 = clamp01(((by2 - dh) / ratio) / origH);
      if (normX2 <= normX1 || normY2 <= normY1) continue;
      const rank = rankPlateCandidateScore([normX1, normY1, normX2, normY2], score);
      if (rank <= bestRank) continue;
      bestRank = rank;
      bestScore = score;
      bestBox = [bx1, by1, bx2, by2];
    }

    const durationMs = Math.round(
      (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt
    );

    if (!bestBox) {
      return { detected: false, bbox: null, confidence: 0, durationMs };
    }

    // Undo letterbox scaling/padding and normalize to [0..1]
    const rawX1 = ((bestBox[0] - dw) / ratio) / origW;
    const rawY1 = ((bestBox[1] - dh) / ratio) / origH;
    const rawX2 = ((bestBox[2] - dw) / ratio) / origW;
    const rawY2 = ((bestBox[3] - dh) / ratio) / origH;

    const w = Math.max(0.01, rawX2 - rawX1);
    const h = Math.max(0.01, rawY2 - rawY1);
    const padX = w * 0.04;
    const padY = h * 0.06;

    const x1 = clamp01(rawX1 - padX);
    const y1 = clamp01(rawY1 - padY);
    const x2 = clamp01(rawX2 + padX);
    const y2 = clamp01(rawY2 + padY);

    if (x2 <= x1 || y2 <= y1) {
      return { detected: false, bbox: null, confidence: 0, durationMs };
    }

    return {
      detected: true,
      bbox: [Number(x1.toFixed(4)), Number(y1.toFixed(4)), Number(x2.toFixed(4)), Number(y2.toFixed(4))],
      confidence: Number(bestScore.toFixed(4)),
      durationMs
    };
  } finally {
    source.cleanup?.();
  }
}
