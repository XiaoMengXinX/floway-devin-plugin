import { SERVER, releaseModels } from './magpie.generated.mjs';

// magpie's code calls a global `fetch` with a server URL its caller passes in,
// while Floway hands out one Fetcher per upstream and request (it carries the
// proxy policy). Each call therefore gets a server URL of its own, and `fetch`
// looks the Fetcher up by that host, which keeps concurrent requests apart.
export interface DevinRequestInit extends RequestInit {
  headers: Record<string, string>;
  body: string | Uint8Array<ArrayBuffer>;
}

export type DevinFetcher = (url: string, init: DevinRequestInit) => Promise<Response>;

const routes = new Map<string, DevinFetcher>();

export const fetch = async (input: string, init: DevinRequestInit): Promise<Response> => {
  const url = new URL(input);
  const fetcher = routes.get(url.host);
  if (fetcher === undefined) throw new Error(`No Floway fetcher is bound to ${url.host}`);
  return fetcher(`${SERVER}${url.pathname}${url.search}`, init);
};

export interface ServerBinding {
  readonly server: string;
  readonly rebind: (fetcher: DevinFetcher) => void;
  readonly release: () => void;
  readonly releaseRequest: () => void;
}

export const bindServer = (fetcher: DevinFetcher): ServerBinding => {
  const host = `${crypto.randomUUID()}.invalid`;
  routes.set(host, fetcher);
  return {
    server: `https://${host}`,
    rebind: next => { routes.set(host, next); },
    release: () => { routes.delete(host); },
    releaseRequest: () => {
      if (routes.get(host) === fetcher) routes.delete(host);
    },
  };
};

// `run` must not return before its last request has been sent. Reading a
// response body afterwards is fine.
export const withServer = async <T>(fetcher: DevinFetcher, run: (server: string) => Promise<T>): Promise<T> => {
  const binding = bindServer(fetcher);
  try {
    return await run(binding.server);
  } finally {
    releaseModels(binding.server);
    binding.release();
  }
};
