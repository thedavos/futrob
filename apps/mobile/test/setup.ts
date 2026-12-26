import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

// Same limit as apps/web: 1 s, the default, is not enough on a busy CI runner.
configure({ asyncUtilTimeout: 5_000 });

Object.assign(globalThis, { __DEV__: false });
