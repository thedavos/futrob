import { postInternalJob, type InternalJobDeps } from "./internal-job.ts";
export async function recoverCandidateRecalculation(deps: InternalJobDeps): Promise<void> {
  const response = await postInternalJob(deps, "/internal/results/candidate-recalculation/run");
  if (!response.ok) throw new Error(`Candidate recalculation returned ${response.status}`);
}
