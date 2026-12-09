export interface MockRestconfServer {
  readonly server: import("node:http").Server;
  listen(port?: number, host?: string): Promise<string>;
  close(): Promise<void>;
}

export interface MockAction {
  /** Decoded resource key of the data node that holds the action, e.g. "juke:player/track=midnight". */
  parentKey: string;
  /** Action name (bare, as it appears in the URL). */
  name: string;
  /** Module that defines the action — the output wrapper follows it. */
  module: string;
  /** When omitted, the mock answers 204; otherwise 200 with the <module>:output wrapper. */
  output?: Record<string, unknown>;
}

export function createMockRestconfServer(options?: {
  data?: Record<string, unknown>;
  /** Module sources served at /yang?module=<name> (default: the oven fixture). */
  modules?: Record<string, string>;
  cors?: boolean;
  actions?: MockAction[];
  /** Opt-in: answer 400 invalid-value to any GET carrying a `fields` parameter. */
  rejectFields?: boolean;
}): MockRestconfServer;
