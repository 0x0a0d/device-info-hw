import type { FetchLike } from "./types.js";

export interface FetchHtmlOptions {
  timeoutMs: number;
  retries: number;
  fetchImpl?: FetchLike;
  retryDelayMs?: number;
}

const DEFAULT_USER_AGENT = "device-info-hw-cli/0.1 (+https://www.deviceinfohw.ru/devices/)";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }
  const timestamp = Date.parse(headerValue);
  if (!Number.isNaN(timestamp)) {
    return Math.max(0, timestamp - Date.now());
  }
  return undefined;
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

/**
 * Fetches an HTML document using native fetch with per-request timeout and exponential-backoff retries.
 */
export async function fetchHtml(url: string, options: FetchHtmlOptions): Promise<string> {
  const fetchFn: FetchLike = options.fetchImpl ?? fetch;
  const baseDelayMs = options.retryDelayMs ?? 300;
  let lastError: unknown;

  for (let attempt = 0; attempt <= options.retries; attempt++) {
    try {
      const response = await fetchFn(url, {
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
          Accept: "text/html,application/xhtml+xml",
        },
        signal: AbortSignal.timeout(options.timeoutMs),
      });

      if (!response.ok) {
        if (isRetryableStatus(response.status) && attempt < options.retries) {
          const retryAfter = parseRetryAfterMs(response.headers.get("retry-after"));
          const backoff = baseDelayMs * 2 ** attempt;
          await sleep(retryAfter ?? backoff);
          continue;
        }
        throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
      }

      return await response.text();
    } catch (error) {
      lastError = error;
      if (attempt < options.retries) {
        const backoff = baseDelayMs * 2 ** attempt;
        await sleep(backoff);
        continue;
      }
      break;
    }
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`Failed to fetch ${url}: ${message}`);
}
