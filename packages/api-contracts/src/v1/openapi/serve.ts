import { stringify } from "yaml";
import { futrobOpenApiV1 } from "./document.ts";

let cachedJsonText: string | undefined;
let cachedYamlText: string | undefined;

export function getOpenApiJsonDocument() {
  return futrobOpenApiV1;
}

export function getOpenApiJsonText(): string {
  cachedJsonText ??= `${JSON.stringify(futrobOpenApiV1, null, 2)}\n`;
  return cachedJsonText;
}

export function getOpenApiYamlText(): string {
  cachedYamlText ??= stringify(futrobOpenApiV1);
  return cachedYamlText;
}
