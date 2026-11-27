import type { CrawlSource, SearchFilterOptions } from "./types.js";

export const BASE_URL = "https://www.deviceinfohw.ru/devices/";

/**
 * Builds the entry page URL (`index.php` or `uploads.php`) used to retrieve filter dropdown options.
 */
export function buildFiltersUrl(source: CrawlSource): string {
  const endpoint = source === "uploads" ? "uploads.php" : "index.php";
  return new URL(endpoint, BASE_URL).toString();
}

/**
 * Builds a paginated search URL for either `index.php` (database) or `uploads.php` (last uploads).
 */
export function buildSearchUrl(options: SearchFilterOptions, page = 1): string {
  const endpoint = options.source === "uploads" ? "uploads.php" : "index.php";
  const url = new URL(endpoint, BASE_URL);
  const params = new URLSearchParams();

  if (page > 1) {
    params.set("page", String(page));
  }

  if (
    options.source === "uploads" &&
    (options.model !== undefined || options.vendor !== undefined)
  ) {
    if (options.model !== undefined) {
      params.set("model", options.model);
    }
    if (options.brand !== undefined) {
      params.set("brand", options.brand);
    }
    if (options.vendor !== undefined) {
      params.set("vendor", options.vendor);
    }
    if (options.platform !== undefined) {
      params.set("platform", options.platform);
    }
    if (options.cpu !== undefined) {
      params.set("cpu", options.cpu);
    }
    if (options.filterKey !== undefined) {
      params.set("filter_key", options.filterKey);
    }
    if (options.filter !== undefined) {
      params.set("filter", options.filter);
    }
  } else {
    params.set("platform", options.platform ?? "PLATFORM");
    params.set("cpu", options.cpu ?? "CPU");
    params.set("brand", options.brand ?? "BRAND");
    params.set("filter_key", options.filterKey ?? "KEY");
    params.set("filter", options.filter ?? "");
    params.set("submit", "");
  }

  url.search = params.toString();
  return url.toString();
}

/**
 * Resolves a relative link from deviceinfohw.ru against BASE_URL.
 */
export function resolveDeviceUrl(href: string): string {
  return new URL(href, BASE_URL).toString();
}

/**
 * Extracts the `item` query parameter from an item detail href/URL.
 */
export function extractItemId(href: string): string | undefined {
  try {
    const resolved = new URL(href, BASE_URL);
    const id = resolved.searchParams.get("item");
    return id && id.trim().length > 0 ? id.trim() : undefined;
  } catch {
    return undefined;
  }
}
