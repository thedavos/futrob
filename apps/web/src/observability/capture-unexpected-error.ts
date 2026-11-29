import { createIsomorphicFn } from "@tanstack/react-start";
import { captureBrowserErrorLazily } from "./sentry-browser-loader.ts";
import { captureWorkerError } from "./sentry.ts";

/**
 * Reports a defect with the Sentry SDK of the current runtime: the Worker SDK
 * during SSR, the browser SDK after hydration. The Start compiler drops the
 * other branch (and its SDK) from each bundle; the browser SDK loads lazily.
 */
export const captureUnexpectedError = createIsomorphicFn()
  .server(captureWorkerError)
  .client(captureBrowserErrorLazily);
