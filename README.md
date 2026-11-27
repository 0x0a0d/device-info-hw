[English](README.md) | [Tiếng Việt](i18n/README.vi.md) | [日本語](i18n/README.ja.md)

# device-info-hw

CLI crawler and TypeScript library for querying hardware specifications from [Device Info HW](https://www.deviceinfohw.ru/devices/).

- **Default source (`index.php`)**: Crawls the deduplicated **Database** view (grouped by `MANUFACTURER`, `BRAND`, `MODEL`, `PLATFORM`, including report counts `reportsCount`).
- **Uploads source (`-u` / `--source-upload`)**: Crawls the **Last uploads** (`uploads.php`) feed containing individual device submissions.
- **Concurrent fetching**: Uses native `fetch` with a bounded worker pool (`-j/--concurrency`, default `8`) and automatic retries with backoff.
- **Clean JSON output**: Merges `item.php` detail specs with list-only columns (`MODEM`, `ANDROID`, `reportsCount`, `reportsUrl`) and writes JSON to `stdout` or `-o/--output`.

## Usage

```bash
npx device-info-hw [options]
```

### Quick Examples

```bash
# Search Database (index.php) for "redmi note 15" under brand Redmi and save to JSON
npx device-info-hw -b Redmi -k MODEL_NAME -f "redmi note 15" -o redmi-note-15.json

# Search Last uploads (uploads.php) with concurrency 10 and limit 20 items
npx device-info-hw -u -b Redmi -k MODEL_NAME -f "redmi note 15" -j 10 -l 20

# Pipe JSON output directly to jq (progress logs go to stderr)
npx device-info-hw -b Redmi -k MODEL_NAME -f "redmi note 15" | jq '.[0]'

# Drill into individual uploads for a specific model from Database
npx device-info-hw -u --model 25080RABDG -b Redmi --vendor Xiaomi -p mt6878
```

## CLI Options

| Flag                     | Description                                                            | Default    |
| :----------------------- | :--------------------------------------------------------------------- | :--------- |
| `-u, --source-upload`    | Crawl `uploads.php` (Last uploads) instead of `index.php`              | `false`    |
| `-s, --source <type>`    | Source endpoint: `database` or `uploads`                               | `database` |
| `-p, --platform <name>`  | Platform filter                                                        | `PLATFORM` |
| `-c, --cpu <name>`       | CPU filter                                                             | `CPU`      |
| `-b, --brand <name>`     | Brand filter (e.g. `Redmi`, `Samsung`)                                 | `BRAND`    |
| `-k, --filter-key <key>` | Filter field key (`MODEL_NAME`, `MODEL`, `SOC`, `GPU`, `CAMERA`, ...)  | `KEY`      |
| `-f, --filter <text>`    | Search filter text                                                     | `""`       |
| `--model <value>`        | Exact `model` query parameter (for `uploads.php`)                      | —          |
| `--vendor <value>`       | Exact `vendor` query parameter (for `uploads.php`)                     | —          |
| `-m, --max-pages <n>`    | Maximum list pages to crawl                                            | all pages  |
| `-l, --limit <n>`        | Maximum device items to fetch                                          | all items  |
| `-j, --concurrency <n>`  | Max concurrent `item.php` detail requests                              | `8`        |
| `--timeout <ms>`         | Per-request timeout in milliseconds                                    | `15000`    |
| `--retries <n>`          | Retry attempts on transient HTTP/network failures                      | `2`        |
| `-o, --output <file>`    | Write JSON output to file instead of `stdout`                          | `stdout`   |
| `-F, --filters`          | Output available filter values (`platforms`, `cpus`, `brands`, `keys`) | `false`    |
| `-v, --verbose`          | Print detailed progress logs to `stderr`                               | `false`    |
| `-h, --help`             | Show help message (includes version)                                   | —          |
| `-V, --version`          | Show CLI version                                                       | —          |

## Output Format

Outputs a JSON array of device objects. Detail fields from `item.php` are merged with list-only fields (`MODEM`, `ANDROID`, `reportsCount`, `reportsUrl`), and `</br>`-separated values (such as `CAMERA` or `OTHER`) are normalized into string arrays when multiple entries exist.

```json
[
  {
    "id": "127578",
    "url": "https://www.deviceinfohw.ru/devices/item.php?item=127578",
    "source": "database",
    "reportsCount": 12,
    "reportsUrl": "https://www.deviceinfohw.ru/devices/uploads.php?model=25080RABDG&brand=Redmi&vendor=Xiaomi&platform=mt6878",
    "appVersion": "5.25.0-",
    "MANUFACTURER": "Xiaomi",
    "BRAND": "Redmi",
    "MODEL": "25080RABDG",
    "MODEL_NAME": "REDMI Note 15 Pro 5G",
    "PLATFORM": "mt6878",
    "SOC": "Dimensity 7400-Ultra",
    "CAMERA": ["s5khpe_aac_ii", "ov20b_aac_ii", "ov08f10_aac_ii"],
    "MODEM": "MOLY.NR17.R1.MP5.TC8.PR2.SP.V5.P48,MOLY.NR17.R1.MP5.TC8.PR2.SP.V5.P48",
    "API": "16 (36)"
  }
]
```

If an individual `item.php` request fails after all retries, the batch continues and the entry retains its list-table fields alongside an `"error"` field.

## Development

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

## Credits

All hardware data belongs to **Device Info HW** (`https://www.deviceinfohw.ru/`), created and maintained by **andr7e** (© 2016–2026 Device Info HW). Please respect the origin server by keeping concurrency reasonable (`-j`).
