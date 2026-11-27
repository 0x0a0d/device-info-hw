#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { crawlDevices, fetchFilters } from "./crawler.js";
import type { CliOptions, CrawlSource } from "./types.js";

const DEFAULT_CONCURRENCY = 8;
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_RETRIES = 2;

export function buildHelpText(version?: string): string {
  const header = version ? `device-info-hw v${version}\n\n` : "";
  return `${header}Usage: device-info-hw [options]

Crawl device hardware specs from https://www.deviceinfohw.ru/devices/
Defaults to Database (index.php). Use -u/--source-upload for Last uploads (uploads.php).

Options:
  -u, --source-upload        Crawl uploads.php (Last uploads) instead of index.php
  -s, --source <type>        Source endpoint: "database" (default) or "uploads"
  -p, --platform <name>      Platform filter (default: PLATFORM)
  -c, --cpu <name>           CPU filter (default: CPU)
  -b, --brand <name>         Brand filter (e.g. Redmi, Samsung)
  -k, --filter-key <key>     Filter field key (e.g. MODEL_NAME, MODEL, SOC, GPU, CAMERA)
  -f, --filter <text>        Filter search text (e.g. "redmi note 15")
      --model <value>        Exact model query param (primarily for uploads.php)
      --vendor <value>       Exact vendor query param (primarily for uploads.php)
  -m, --max-pages <n>        Maximum result pages to crawl (default: all)
  -l, --limit <n>            Maximum device items to fetch (default: all)
  -j, --concurrency <n>      Concurrent detail page requests (default: ${DEFAULT_CONCURRENCY})
      --timeout <ms>         Request timeout in milliseconds (default: ${DEFAULT_TIMEOUT_MS})
      --retries <n>          Retry attempts per failed request (default: ${DEFAULT_RETRIES})
  -o, --output <file>        Write JSON output to file (default: stdout)
  -F, --filters              Output available filter values (platforms, cpus, brands, keys)
  -v, --verbose              Print detailed progress logs to stderr (default: quiet)
  -h, --help                 Show this help message
  -V, --version              Show CLI version

Examples:
  npx device-info-hw -F
  npx device-info-hw -b Redmi -k MODEL_NAME -f "redmi note 15" -o redmi-note-15.json
  npx device-info-hw -u -b Redmi -k MODEL_NAME -f "redmi note 15" -j 8 -l 20
  npx device-info-hw -u --model 25080RABDG -b Redmi --vendor Xiaomi -p mt6878
`;
}

function parsePositiveInt(raw: string | undefined, flagName: string, min = 1): number | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`Invalid value for ${flagName}: "${raw}" (expected integer >= ${min})`);
  }
  return value;
}

export function parseCliArgs(argv: readonly string[]): CliOptions {
  const { values, positionals } = parseArgs({
    args: [...argv],
    strict: true,
    allowPositionals: true,
    options: {
      "source-upload": { type: "boolean", short: "u" },
      source: { type: "string", short: "s" },
      platform: { type: "string", short: "p" },
      cpu: { type: "string", short: "c" },
      brand: { type: "string", short: "b" },
      "filter-key": { type: "string", short: "k" },
      filter: { type: "string", short: "f" },
      model: { type: "string" },
      vendor: { type: "string" },
      "max-pages": { type: "string", short: "m" },
      limit: { type: "string", short: "l" },
      concurrency: { type: "string", short: "j" },
      timeout: { type: "string" },
      retries: { type: "string" },
      output: { type: "string", short: "o" },
      filters: { type: "boolean", short: "F" },
      verbose: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "V" },
    },
  });

  if (positionals.length > 0) {
    throw new Error(
      `Unexpected positional argument(s): ${positionals.join(", ")}. Use flags instead (run with --help).`,
    );
  }

  let source: CrawlSource = "database";
  if (values.source !== undefined) {
    if (values.source !== "database" && values.source !== "uploads") {
      throw new Error(`Invalid --source "${values.source}". Expected "database" or "uploads".`);
    }
    source = values.source;
  }
  if (values["source-upload"]) {
    if (values.source === "database") {
      throw new Error(
        "Conflicting flags: cannot combine -u/--source-upload with --source database.",
      );
    }
    source = "uploads";
  }

  const maxPages = parsePositiveInt(values["max-pages"], "--max-pages", 1);
  const limit = parsePositiveInt(values.limit, "--limit", 1);
  const concurrency =
    parsePositiveInt(values.concurrency, "--concurrency", 1) ?? DEFAULT_CONCURRENCY;
  const timeoutMs = parsePositiveInt(values.timeout, "--timeout", 100) ?? DEFAULT_TIMEOUT_MS;
  const retries = parsePositiveInt(values.retries, "--retries", 0) ?? DEFAULT_RETRIES;

  const onlyVerboseOrEmpty =
    argv.length === 0 ||
    Object.entries(values).every(([key, value]) => key === "verbose" || value === undefined);

  const options: CliOptions = {
    source,
    concurrency,
    timeoutMs,
    retries,
    filters: Boolean(values.filters),
    verbose: Boolean(values.verbose),
    help: Boolean(values.help) || onlyVerboseOrEmpty,
    version: Boolean(values.version),
  };

  if (values.platform !== undefined) options.platform = values.platform;
  if (values.cpu !== undefined) options.cpu = values.cpu;
  if (values.brand !== undefined) options.brand = values.brand;
  if (values["filter-key"] !== undefined) options.filterKey = values["filter-key"];
  if (values.filter !== undefined) options.filter = values.filter;
  if (values.model !== undefined) options.model = values.model;
  if (values.vendor !== undefined) options.vendor = values.vendor;
  if (maxPages !== undefined) options.maxPages = maxPages;
  if (limit !== undefined) options.limit = limit;
  if (values.output !== undefined) options.output = values.output;

  return options;
}

async function readPackageVersion(): Promise<string> {
  try {
    const pkgPath = new URL("../package.json", import.meta.url);
    const raw = await readFile(pkgPath, "utf8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    return typeof parsed.version === "string" ? parsed.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

async function writeJsonOutput(
  data: unknown,
  outputPath: string | undefined,
  io: CliIo,
): Promise<void> {
  const json = `${JSON.stringify(data, null, 2)}\n`;
  if (outputPath) {
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, json, "utf8");
  } else {
    io.stdout(json);
  }
}

export async function runCli(
  argv: readonly string[],
  io: CliIo = {
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
  },
): Promise<number> {
  let options: CliOptions;
  try {
    options = parseCliArgs(argv);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.stderr(`Error: ${message}\n`);
    return 2;
  }

  if (options.help) {
    io.stdout(buildHelpText(await readPackageVersion()));
    return 0;
  }

  if (options.version) {
    io.stdout(`${await readPackageVersion()}\n`);
    return 0;
  }

  try {
    if (options.filters) {
      if (options.verbose) {
        io.stderr(`Fetching filters from ${options.source}...\n`);
      }
      const filters = await fetchFilters(options);
      await writeJsonOutput(filters, options.output, io);
      if (options.output && options.verbose) {
        io.stderr(`Saved filters to ${options.output}.\n`);
      }
      return 0;
    }

    if (options.verbose) {
      io.stderr(`Crawling ${options.source} (concurrency=${options.concurrency})...\n`);
    }

    const records = await crawlDevices(options, {
      onProgress(event) {
        if (!options.verbose) {
          return;
        }
        if (event.phase === "list" && event.total > 0) {
          io.stderr(`[list] page ${event.current}/${event.total}\n`);
        } else if (event.phase === "detail") {
          if (event.error) {
            io.stderr(
              `[detail] ${event.current}/${event.total} item=${event.itemId ?? "?"} FAILED: ${event.error}\n`,
            );
          } else if (event.current === event.total || event.current % 10 === 0) {
            io.stderr(`[detail] ${event.current}/${event.total}\n`);
          }
        }
      },
    });

    await writeJsonOutput(records, options.output, io);
    if (options.output && options.verbose) {
      const failedCount = records.filter((item) => item.error !== undefined).length;
      io.stderr(
        `Saved ${records.length} device(s) to ${options.output}${failedCount > 0 ? ` (${failedCount} detail errors)` : ""}.\n`,
      );
    }

    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.stderr(`Fatal error: ${message}\n`);
    return 1;
  }
}

function isExecutedAsMain(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isExecutedAsMain()) {
  const exitCode = await runCli(process.argv.slice(2));
  process.exitCode = exitCode;
}
