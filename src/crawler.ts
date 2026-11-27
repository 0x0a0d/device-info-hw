import { mapWithConcurrency } from "./concurrency.js";
import { fetchHtml } from "./http.js";
import { parseDetailPage, parseFilters, parseListPage } from "./parser.js";
import type {
  CrawlOptions,
  CrawlProgressEvent,
  DeviceRecord,
  FetchLike,
  FiltersResult,
  ListRow,
} from "./types.js";
import { buildFiltersUrl, buildSearchUrl } from "./url.js";

export interface CrawlDependencies {
  fetchImpl?: FetchLike;
  retryDelayMs?: number;
  onProgress?: (event: CrawlProgressEvent) => void;
}

function buildHttpOptions(
  options: Pick<CrawlOptions, "timeoutMs" | "retries">,
  deps: CrawlDependencies,
) {
  return {
    timeoutMs: options.timeoutMs,
    retries: options.retries,
    ...(deps.fetchImpl ? { fetchImpl: deps.fetchImpl } : {}),
    ...(deps.retryDelayMs !== undefined ? { retryDelayMs: deps.retryDelayMs } : {}),
  };
}

/**
 * Fetches available filter dropdown options (`platforms`, `cpus`, `brands`, `keys`).
 */
export async function fetchFilters(
  options: Pick<CrawlOptions, "source" | "timeoutMs" | "retries">,
  deps: CrawlDependencies = {},
): Promise<FiltersResult> {
  const url = buildFiltersUrl(options.source);
  const html = await fetchHtml(url, buildHttpOptions(options, deps));
  const filters = parseFilters(html);
  return {
    source: options.source,
    url,
    ...filters,
  };
}

function mergeRowAndDetail(
  row: ListRow,
  options: CrawlOptions,
  detail?: ReturnType<typeof parseDetailPage>,
  errorMessage?: string,
): DeviceRecord {
  const record: DeviceRecord = {
    id: row.id,
    url: row.url,
    source: options.source,
  };

  if (row.reportsCount !== undefined) {
    record.reportsCount = row.reportsCount;
  }
  if (row.reportsUrl !== undefined) {
    record.reportsUrl = row.reportsUrl;
  }
  if (detail?.appVersion !== undefined) {
    record.appVersion = detail.appVersion;
  }

  // Start with list-table columns (includes MODEM, ANDROID, etc.), then overlay richer detail fields.
  for (const [key, value] of Object.entries(row.fields)) {
    record[key] = value;
  }
  if (detail) {
    for (const [key, value] of Object.entries(detail.fields)) {
      record[key] = value;
    }
  }

  if (errorMessage !== undefined) {
    record.error = errorMessage;
  }

  return record;
}

/**
 * Crawls list pages (`index.php` or `uploads.php`) and fetches detail pages concurrently.
 */
export async function crawlDevices(
  options: CrawlOptions,
  deps: CrawlDependencies = {},
): Promise<DeviceRecord[]> {
  const httpOptions = buildHttpOptions(options, deps);

  const page1Url = buildSearchUrl(options, 1);
  const page1Html = await fetchHtml(page1Url, httpOptions);
  const page1 = parseListPage(page1Html, options.source);

  const targetPages =
    options.maxPages !== undefined
      ? Math.min(page1.totalPages, options.maxPages)
      : page1.totalPages;

  deps.onProgress?.({
    phase: "list",
    current: page1.totalPages === 0 ? 0 : 1,
    total: targetPages,
  });

  const collectedRows: ListRow[] = [...page1.rows];

  const needMorePages =
    targetPages > 1 && (options.limit === undefined || collectedRows.length < options.limit);

  if (needMorePages) {
    const remainingPageNumbers: number[] = [];
    for (let page = 2; page <= targetPages; page++) {
      remainingPageNumbers.push(page);
    }

    const listConcurrency = Math.min(options.concurrency, 4);
    const remainingPages = await mapWithConcurrency(
      remainingPageNumbers,
      listConcurrency,
      async (pageNum) => {
        const url = buildSearchUrl(options, pageNum);
        const html = await fetchHtml(url, httpOptions);
        const parsed = parseListPage(html, options.source);
        deps.onProgress?.({
          phase: "list",
          current: pageNum,
          total: targetPages,
        });
        return parsed;
      },
    );

    for (const pageResult of remainingPages) {
      collectedRows.push(...pageResult.rows);
    }
  }

  const rowsToFetch =
    options.limit !== undefined ? collectedRows.slice(0, options.limit) : collectedRows;

  if (rowsToFetch.length === 0) {
    return [];
  }

  let completedDetails = 0;
  const totalDetails = rowsToFetch.length;

  return mapWithConcurrency(rowsToFetch, options.concurrency, async (row) => {
    try {
      const detailHtml = await fetchHtml(row.url, httpOptions);
      const detail = parseDetailPage(detailHtml);
      completedDetails += 1;
      deps.onProgress?.({
        phase: "detail",
        current: completedDetails,
        total: totalDetails,
        itemId: row.id,
      });
      return mergeRowAndDetail(row, options, detail);
    } catch (error) {
      completedDetails += 1;
      const message = error instanceof Error ? error.message : String(error);
      deps.onProgress?.({
        phase: "detail",
        current: completedDetails,
        total: totalDetails,
        itemId: row.id,
        error: message,
      });
      return mergeRowAndDetail(row, options, undefined, message);
    }
  });
}
