import type { WallHarness } from "./wall.ts";

/** The routes that start a job. */
export type JobRoute = "render" | "clear";

/** The parts of the result request, as the page sends them: no product photos. */
const RESULT_PARTS: Readonly<Record<JobRoute, readonly string[]>> = {
  render: ["photo", "sketch", "spec"],
  clear: ["photo", "region", "detected"],
};

/** The result request's form: the start's `photo`, `sketch` and `spec` (or `region`), nothing else. */
export function resultForm(route: JobRoute, start: FormData): FormData {
  const form = new FormData();
  for (const [name, value] of start.entries()) {
    if (RESULT_PARTS[route].includes(name)) form.append(name, value);
  }
  return form;
}

/**
 * What the page does, short of polling: starts the job and, when the start answers 202, collects
 * its result with the parts the page sends (`resultForm`). Answers the start's response when it
 * is not 202, otherwise the result's.
 */
export async function runJob(
  harness: WallHarness,
  route: JobRoute,
  form: FormData,
  init: { cookie?: string | null; headers?: Record<string, string> } = {},
): Promise<Response> {
  const started = await harness.post(route, form, init);
  if (started.status !== 202) return started;
  const { jobId } = (await started.json()) as { jobId: string };
  return collect(harness, route, jobId, form, init);
}

/**
 * `POST /api/wall/<route>/:jobId/result` with the access cookie unless `init.cookie` is null; it
 * sends the parts of `start` the page sends (`resultForm`).
 */
export function collect(
  harness: WallHarness,
  route: JobRoute,
  jobId: string,
  form: FormData,
  init: { cookie?: string | null; headers?: Record<string, string> } = {},
): Promise<Response> {
  return harness.postTo(
    `${route}/${jobId}/result`,
    resultForm(route, form),
    init,
  );
}
