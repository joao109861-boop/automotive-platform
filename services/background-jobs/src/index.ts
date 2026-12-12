export function getBackgroundJobsStatus() {
  return {
    service: "background-jobs",
    status: "scaffold-reserved",
    targetStage: "etapa-05"
  } as const;
}
