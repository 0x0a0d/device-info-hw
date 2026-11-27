export type CrawlSource = "database" | "uploads";

export type FieldValue = string | string[];

export interface SearchFilterOptions {
  source: CrawlSource;
  platform?: string;
  cpu?: string;
  brand?: string;
  filterKey?: string;
  filter?: string;
  model?: string;
  vendor?: string;
}

export interface CrawlOptions extends SearchFilterOptions {
  maxPages?: number;
  limit?: number;
  concurrency: number;
  timeoutMs: number;
  retries: number;
}

export interface CliOptions extends CrawlOptions {
  output?: string;
  filters: boolean;
  verbose: boolean;
  help: boolean;
  version: boolean;
}

export interface FilterValues {
  platforms: string[];
  cpus: string[];
  brands: string[];
  keys: string[];
}

export interface FiltersResult extends FilterValues {
  source: CrawlSource;
  url: string;
}

export interface ListRow {
  id: string;
  url: string;
  reportsCount?: number;
  reportsUrl?: string;
  fields: Record<string, FieldValue>;
}

export interface ListPageResult {
  rows: ListRow[];
  totalPages: number;
  currentPage: number;
}

export interface DetailPageResult {
  fields: Record<string, FieldValue>;
  appVersion?: string;
}

export interface DeviceRecord {
  id: string;
  url: string;
  source: CrawlSource;
  reportsCount?: number;
  reportsUrl?: string;
  appVersion?: string;
  error?: string;
  [key: string]: FieldValue | number | undefined;
}

export interface CrawlProgressEvent {
  phase: "list" | "detail";
  current: number;
  total: number;
  itemId?: string;
  error?: string;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
