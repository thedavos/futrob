export type LogLevel = "info" | "warn" | "error";

/** Structured fields attached to a log event. Keep values transport-safe. */
export type LogFields = Readonly<Record<string, string | number | boolean | null>>;

/**
 * Runtime-agnostic application logger. Implementations decide the sink:
 * styled/plain/json console for Node, CLI and Workers; a native bridge
 * (e.g. Metro pretty-logs plain strings) on React Native.
 */
export interface AppLogger {
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

export interface ConsoleLoggerOptions {
  /** styled = ANSI colors (terminals); plain = no escapes (RN); json = machine. */
  readonly format?: "styled" | "plain" | "json";
  /** Prefix prepended to every event, e.g. "api:http". */
  readonly scope?: string;
}
