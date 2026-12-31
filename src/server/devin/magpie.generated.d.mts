// The parts of the magpie devin plugin this plugin calls.

export interface DevinVariant {
  id: string;
  name: string;
  context: number;
  output: number;
}

export interface DevinFamily {
  uid: string;
  label: string;
  aliases: string[];
  models: DevinVariant[];
}

export interface DevinPrice {
  input: number;
  output: number;
  cache: { read: number };
}

export interface DevinListedModel {
  id: string;
  name: string;
  context: number;
  output: number;
  efforts: string[];
  image: boolean | undefined;
  free?: true;
  cost?: DevinPrice;
}

export interface DevinModelConfigs {
  families: DevinFamily[] | null;
  images: Record<string, boolean> | null;
  free: Set<string>;
  prices: Map<string, DevinPrice>;
  error: string;
}

export interface DevinUsageWindow {
  name: string;
  used?: number;
  span?: number;
  resetsAt?: number | string;
  display?: string;
}

export interface DevinUsage {
  windows: DevinUsageWindow[];
  error?: string;
  balance?: string;
}

interface Account {
  key: string;
  server: string;
  families: readonly DevinFamily[];
  noted?: boolean;
  keep?: DevinKeep | undefined;
}

export interface DevinPing {
  status: number;
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
  error?: string;
}

export interface DevinKeep {
  id: string;
  interval: number;
  max: number;
  model: string;
  onSchedule: () => () => void;
  report: (ping: DevinPing) => void;
}

export const SERVER: string;
export const releaseModels: (server: string) => void;
export const SIGNED_OUT: string;
export const AUTHORIZE: string;
export const exchange: (code: string, verifier: string, redirect: string, server: string) => Promise<{ key: string }>;
export const promptSuggestion: (request: unknown) => boolean;
export const tierOf: (id: string) => [tier: string, effort: string];
export const usage: (key: string, server: string, onStatus: (status: unknown) => void) => Promise<DevinUsage>;
export const _internal: {
  complete: (account: Account, chat: unknown, signal: AbortSignal) => Promise<Response>;
  completeMessages: (account: Account, request: unknown, signal: AbortSignal) => Promise<Response>;
  configsFor: (key: string, server: string) => Promise<DevinModelConfigs>;
  fields: (message: Uint8Array) => { num: number; wire: number; n: number; data: Uint8Array | null }[];
  keepaliveKey: (request: unknown, messages: boolean, headers: Headers) => string;
  keepaliveSettings: () => { interval: number; max: number };
  stopKeepalive: (id: string) => void;
  listed: (
    families: readonly DevinFamily[],
    keep: readonly string[],
    images: Record<string, boolean>,
    free: ReadonlySet<string>,
    prices: ReadonlyMap<string, DevinPrice>,
  ) => DevinListedModel[];
  variantFor: (families: readonly DevinFamily[], model: string, effort: string) => string;
  whoOfStatus: (status: unknown) => { user: string; plan: string } | undefined;
};
