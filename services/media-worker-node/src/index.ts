export function getMediaWorkerNodeStatus() {
  return {
    service: "media-worker-node",
    status: "scaffold-reserved",
    targetStage: "etapa-05"
  } as const;
}
