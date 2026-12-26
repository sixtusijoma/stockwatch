export class HttpError extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(`${new URL(url).host} answered ${status}`);
  }
}

/** Browsers block these cross-origin requests, so the web build goes through the dev proxy in metro.config.js. */
export const route = (url: string) => (process.env.EXPO_OS === 'web' ? `/proxy?url=${encodeURIComponent(url)}` : url);

const RETRY_DELAYS_MS = [400, 1200];

/** SEC search and ALFRED fail with a 5xx now and then and recover at once, so server errors are retried. */
export async function getText(url: string, attempt = 0, headers?: HeadersInit): Promise<string> {
  const response = await fetch(route(url), headers ? { headers } : undefined);
  if (response.ok) return response.text();
  if (response.status < 500 || attempt === RETRY_DELAYS_MS.length) throw new HttpError(response.status, url);
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
  return getText(url, attempt + 1, headers);
}

export const getJson = async <T>(url: string, headers?: HeadersInit): Promise<T> => JSON.parse(await getText(url, 0, headers));
