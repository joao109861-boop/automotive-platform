"use client";

export interface FaceDescriptorResult {
  descriptor: number[];
  score: number;
}

type FaceApiModule = typeof import("@vladmandic/face-api");

const FACE_MODELS_URI = "/face-models";

let faceApiPromise: Promise<FaceApiModule> | null = null;
let modelsLoadedPromise: Promise<void> | null = null;

async function getFaceApi(): Promise<FaceApiModule> {
  if (!faceApiPromise) {
    faceApiPromise = import("@vladmandic/face-api").catch((err: unknown) => {
      faceApiPromise = null;
      throw err;
    });
  }
  return faceApiPromise;
}

/**
 * Carrega os 3 modelos leves locais (detector, 68 pontos e descritor 128-d) a partir de /face-models.
 * Nenhuma imagem é enviada para servidores externos (100% gratuito e LGPD).
 */
export async function ensureFaceModelsLoaded(): Promise<FaceApiModule> {
  const faceapi = await getFaceApi();
  if (!modelsLoadedPromise) {
    modelsLoadedPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(FACE_MODELS_URI),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(FACE_MODELS_URI),
      faceapi.nets.faceRecognitionNet.loadFromUri(FACE_MODELS_URI)
    ])
      .then(() => undefined)
      .catch((err: unknown) => {
        modelsLoadedPromise = null;
        throw err;
      });
  }
  await modelsLoadedPromise;
  return faceapi;
}

/**
 * Extrai o vetor matemático facial de 128 dimensões diretamente de um elemento <video>.
 * Retorna null se nenhum rosto estiver visível ou nítido o suficiente.
 */
export async function extractFaceDescriptorFromVideo(
  video: HTMLVideoElement
): Promise<FaceDescriptorResult | null> {
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }
  const faceapi = await ensureFaceModelsLoaded();
  const detection = await faceapi
    .detectSingleFace(
      video,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.45 })
    )
    .withFaceLandmarks(true)
    .withFaceDescriptor();

  if (!detection) {
    return null;
  }

  return {
    descriptor: Array.from(detection.descriptor),
    score: detection.detection.score
  };
}
