import { type HTMLElement, parse } from "node-html-parser";
import type {
  CrawlSource,
  DetailPageResult,
  FieldValue,
  FilterValues,
  ListPageResult,
  ListRow,
} from "./types.js";
import { extractItemId, resolveDeviceUrl } from "./url.js";

function cleanText(raw: string): string {
  return raw
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function preprocessBrokenBreaks(html: string): string {
  return html.replace(/<\/?br\s*\/?>/gi, "<br />");
}

function normalizeCellValue(cell: HTMLElement): FieldValue | undefined {
  const parts = cell.innerHTML
    .split(/<br\s*\/?>/i)
    .map((segment) => cleanText(parse(segment).text))
    .filter((segment) => segment.length > 0);

  if (parts.length === 0) {
    return undefined;
  }
  if (parts.length === 1) {
    return parts[0];
  }
  return parts;
}

function parsePagination(
  root: HTMLElement,
  rowCount: number,
): { currentPage: number; totalPages: number } {
  if (rowCount === 0) {
    return { currentPage: 1, totalPages: 0 };
  }

  let currentPage = 1;
  const currentEl = root.querySelector("span.pagecurrent");
  if (currentEl) {
    const parsed = Number.parseInt(cleanText(currentEl.text), 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      currentPage = parsed;
    }
  }

  let maxPage = currentPage;
  for (const link of root.querySelectorAll("span.pagelink a")) {
    const href = link.getAttribute("href");
    if (!href) {
      continue;
    }
    try {
      const parsedUrl = new URL(href, "https://www.deviceinfohw.ru/devices/");
      const pageParam = parsedUrl.searchParams.get("page");
      if (pageParam) {
        const pageNum = Number.parseInt(pageParam, 10);
        if (Number.isFinite(pageNum) && pageNum > maxPage) {
          maxPage = pageNum;
        }
      }
    } catch {
      // Ignore malformed pagination hrefs.
    }
  }

  return { currentPage, totalPages: maxPage };
}

/**
 * Parses an `index.php` or `uploads.php` result HTML page into structured rows and pagination info.
 */
export function parseListPage(html: string, _source: CrawlSource): ListPageResult {
  const root = parse(preprocessBrokenBreaks(html));
  const table = root.querySelector("table.table-striped");
  if (!table) {
    return { rows: [], totalPages: 0, currentPage: 1 };
  }

  const allRows = table.querySelectorAll("tr");
  const headerRow = allRows.find((tr) => tr.classList.contains("header"));
  const headers = headerRow
    ? headerRow.querySelectorAll("th").map((th) => cleanText(th.text).toUpperCase())
    : [];

  const rows: ListRow[] = [];

  for (const tr of allRows) {
    if (tr === headerRow) {
      continue;
    }

    const cells = tr.querySelectorAll("td");
    if (cells.length === 0) {
      continue;
    }

    const fields: Record<string, FieldValue> = {};
    let itemId: string | undefined;
    let detailUrl: string | undefined;
    let reportsCount: number | undefined;
    let reportsUrl: string | undefined;

    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (!cell) {
        continue;
      }
      const header = headers[i] ?? `COL_${i}`;
      const value = normalizeCellValue(cell);

      const anchors = cell.querySelectorAll("a");
      for (const anchor of anchors) {
        const href = anchor.getAttribute("href");
        if (!href) {
          continue;
        }
        if (href.includes("item.php")) {
          const parsedId = extractItemId(href);
          if (parsedId) {
            itemId = parsedId;
            detailUrl = resolveDeviceUrl(href);
          }
        } else if (header === "R" && href.includes("uploads.php")) {
          reportsUrl = resolveDeviceUrl(href);
          const count = Number.parseInt(cleanText(anchor.text), 10);
          if (Number.isFinite(count)) {
            reportsCount = count;
          }
        }
      }

      if (header !== "R" && value !== undefined) {
        fields[header] = value;
      }
    }

    if (itemId && detailUrl) {
      const row: ListRow = {
        id: itemId,
        url: detailUrl,
        fields,
      };
      if (reportsCount !== undefined) {
        row.reportsCount = reportsCount;
      }
      if (reportsUrl !== undefined) {
        row.reportsUrl = reportsUrl;
      }
      rows.push(row);
    }
  }

  const { currentPage, totalPages } = parsePagination(root, rows.length);
  return { rows, totalPages, currentPage };
}

/**
 * Parses an `item.php?item=<id>` detail page into key-value specs and optional app version.
 */
export function parseDetailPage(html: string): DetailPageResult {
  const root = parse(preprocessBrokenBreaks(html));
  const fields: Record<string, FieldValue> = {};

  const table = root.querySelector("table.table-striped");
  if (table) {
    for (const tr of table.querySelectorAll("tr")) {
      if (tr.classList.contains("header")) {
        continue;
      }
      const cells = tr.querySelectorAll("td");
      const keyCell = cells[0];
      const valueCell = cells[1];
      if (!keyCell || !valueCell) {
        continue;
      }
      const key = cleanText(keyCell.text).toUpperCase();
      if (!key) {
        continue;
      }
      const value = normalizeCellValue(valueCell);
      if (value !== undefined) {
        fields[key] = value;
      }
    }
  }

  let appVersion: string | undefined;
  const verLabel = root.querySelector("label[name='ver']");
  if (verLabel) {
    const text = cleanText(verLabel.text).replace(/^Created by version\s+/i, "");
    if (text.length > 0) {
      appVersion = text;
    }
  }

  const result: DetailPageResult = { fields };
  if (appVersion !== undefined) {
    result.appVersion = appVersion;
  }
  return result;
}

const FILTER_SELECT_FIELDS = [
  { key: "platforms", name: "platform", placeholder: "PLATFORM" },
  { key: "cpus", name: "cpu", placeholder: "CPU" },
  { key: "brands", name: "brand", placeholder: "BRAND" },
  { key: "keys", name: "filter_key", placeholder: "KEY" },
] as const;

function extractSelectOptions(root: HTMLElement, name: string, placeholder: string): string[] {
  const seen = new Set<string>();
  const values: string[] = [];

  for (const option of root.querySelectorAll(`select[name='${name}'] option`)) {
    const raw = option.getAttribute("value") ?? option.text;
    const value = cleanText(raw);
    if (!value || value === placeholder || seen.has(value)) {
      continue;
    }
    seen.add(value);
    values.push(value);
  }

  return values;
}

/**
 * Extracts available `platforms`, `cpus`, `brands`, and `keys` filter options from the page form.
 */
export function parseFilters(html: string): FilterValues {
  const root = parse(html);
  const result: FilterValues = {
    platforms: [],
    cpus: [],
    brands: [],
    keys: [],
  };

  for (const field of FILTER_SELECT_FIELDS) {
    result[field.key] = extractSelectOptions(root, field.name, field.placeholder);
  }

  return result;
}
