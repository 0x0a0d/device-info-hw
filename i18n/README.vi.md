[English](../README.md) | [Tiếng Việt](README.vi.md) | [日本語](README.ja.md)

# device-info-hw

Công cụ CLI và thư viện TypeScript dùng để crawl thông số phần cứng thiết bị từ [Device Info HW](https://www.deviceinfohw.ru/devices/).

- **Nguồn mặc định (`index.php`)**: Crawl trang **Database** đã được tổng hợp/khử trùng theo `(MANUFACTURER, BRAND, MODEL, PLATFORM)`, kèm số lượng report (`reportsCount`).
- **Nguồn uploads (`-u` / `--source-upload`)**: Crawl trang **Last uploads** (`uploads.php`) chứa từng bản upload riêng lẻ theo thời gian.
- **Tải song song đa luồng (multi-concurrency)**: Sử dụng native `fetch` với worker pool giới hạn đồng thời (`-j/--concurrency`, mặc định `8`) và tự động retry khi gặp lỗi mạng/server tạm thời.
- **Xuất JSON sạch**: Gộp thông số chi tiết từ `item.php` với các cột chỉ có trên bảng danh sách (`MODEM`, `ANDROID`, `reportsCount`, `reportsUrl`), in ra `stdout` hoặc ghi ra file qua `-o/--output`.

## Cách sử dụng

```bash
npx device-info-hw [options]
```

### Ví dụ nhanh

```bash
# Tìm trong Database (index.php) các máy "redmi note 15" của hãng Redmi và xuất ra file JSON
npx device-info-hw -b Redmi -k MODEL_NAME -f "redmi note 15" -o redmi-note-15.json

# Crawl Last uploads (uploads.php) với concurrency = 10, giới hạn 20 thiết bị
npx device-info-hw -u -b Redmi -k MODEL_NAME -f "redmi note 15" -j 10 -l 20

# Pipe JSON trực tiếp sang jq (log tiến trình được tách riêng ra stderr)
npx device-info-hw -b Redmi -k MODEL_NAME -f "redmi note 15" | jq '.[0]'

# Xem các bản upload lẻ của một model cụ thể từ Database
npx device-info-hw -u --model 25080RABDG -b Redmi --vendor Xiaomi -p mt6878
```

## Tùy chọn CLI

| Flag                     | Mô tả                                                                   | Mặc định     |
| :----------------------- | :---------------------------------------------------------------------- | :----------- |
| `-u, --source-upload`    | Crawl `uploads.php` (Last uploads) thay cho `index.php`                 | `false`      |
| `-s, --source <type>`    | Chọn nguồn dữ liệu: `database` hoặc `uploads`                           | `database`   |
| `-p, --platform <name>`  | Bộ lọc platform                                                         | `PLATFORM`   |
| `-c, --cpu <name>`       | Bộ lọc CPU                                                              | `CPU`        |
| `-b, --brand <name>`     | Bộ lọc hãng (vd: `Redmi`, `Samsung`)                                    | `BRAND`      |
| `-k, --filter-key <key>` | Trường cần lọc (`MODEL_NAME`, `MODEL`, `SOC`, `GPU`, `CAMERA`, ...)     | `KEY`        |
| `-f, --filter <text>`    | Chuỗi từ khóa tìm kiếm                                                  | `""`         |
| `--model <value>`        | Tham số `model` (thường dùng với `uploads.php`)                         | —            |
| `--vendor <value>`       | Tham số `vendor` (thường dùng với `uploads.php`)                        | —            |
| `-m, --max-pages <n>`    | Số trang danh sách tối đa sẽ crawl                                      | tất cả trang |
| `-l, --limit <n>`        | Số thiết bị tối đa sẽ tải chi tiết                                      | tất cả       |
| `-j, --concurrency <n>`  | Số request tải `item.php` đồng thời tối đa                              | `8`          |
| `--timeout <ms>`         | Thời gian timeout mỗi request (ms)                                      | `15000`      |
| `--retries <n>`          | Số lần retry khi gặp lỗi mạng / 429 / 5xx                               | `2`          |
| `-o, --output <file>`    | Ghi kết quả JSON ra file thay vì `stdout`                               | `stdout`     |
| `-F, --filters`          | Trả về danh sách giá trị filter (`platforms`, `cpus`, `brands`, `keys`) | `false`      |
| `-v, --verbose`          | In chi tiết tiến trình ra `stderr`                                      | `false`      |
| `-h, --help`             | Hiển thị hướng dẫn sử dụng (kèm phiên bản)                              | —            |
| `-V, --version`          | Hiển thị phiên bản CLI                                                  | —            |

## Định dạng JSON đầu ra

Kết quả là một mảng JSON chứa các thiết bị. Thông số từ trang `item.php` được gộp cùng các cột chỉ có ở bảng danh sách (`MODEM`, `ANDROID`, `reportsCount`, `reportsUrl`), đồng thời các giá trị phân tách bởi `</br>` (như `CAMERA`, `OTHER`) được tách thành mảng chuỗi gọn gàng.

Nếu một thiết bị tải `item.php` thất bại sau khi retry hết số lần cho phép, phần tử đó vẫn được giữ lại với dữ liệu từ bảng danh sách kèm trường `"error"` để không làm gián đoạn các thiết bị còn lại.

## Phát triển (Development)

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

## Ghi công (Credits)

Toàn bộ dữ liệu phần cứng thuộc về **Device Info HW** (`https://www.deviceinfohw.ru/`), được xây dựng và duy trì bởi **andr7e** (© 2016–2026 Device Info HW). Vui lòng giữ mức `-j/--concurrency` hợp lý để tránh gây quá tải cho máy chủ gốc.
