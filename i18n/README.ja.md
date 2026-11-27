[English](../README.md) | [Tiếng Việt](README.vi.md) | [日本語](README.ja.md)

# device-info-hw

[Device Info HW](https://www.deviceinfohw.ru/devices/) から端末のハードウェア仕様を取得するための TypeScript 製 CLI クローラー兼ライブラリです。

- **デフォルト取得元 (`index.php`)**: `MANUFACTURER`・`BRAND`・`MODEL`・`PLATFORM` 単位で集約・重複排除された **Database** 一覧（レポート数 `reportsCount` を含む）を取得します。
- **アップロード取得元 (`-u` / `--source-upload`)**: 個別の端末アップロード履歴が並ぶ **Last uploads** (`uploads.php`) を取得します。
- **並列フェッチ**: 標準の `fetch` と上限付きワーカープール（`-j/--concurrency`、デフォルト `8`）およびバックオフ付き自動リトライを使用します。
- **クリーンな JSON 出力**: `item.php` の詳細仕様と一覧テーブル専用列（`MODEM`、`ANDROID`、`reportsCount`、`reportsUrl`）を統合し、`stdout` または `-o/--output` 指定ファイルへ JSON を出力します。

## 使い方

```bash
npx device-info-hw [options]
```

### 使用例

```bash
# Database (index.php) から Redmi の "redmi note 15" を検索して JSON ファイルへ保存
npx device-info-hw -b Redmi -k MODEL_NAME -f "redmi note 15" -o redmi-note-15.json

# Last uploads (uploads.php) を同時接続数 10・最大 20 件で取得
npx device-info-hw -u -b Redmi -k MODEL_NAME -f "redmi note 15" -j 10 -l 20

# JSON 出力を直接 jq へパイプ（進捗ログは stderr に出力されます）
npx device-info-hw -b Redmi -k MODEL_NAME -f "redmi note 15" | jq '.[0]'

# Database 上の特定モデルの個別アップロード一覧を取得
npx device-info-hw -u --model 25080RABDG -b Redmi --vendor Xiaomi -p mt6878
```

## CLI オプション

| フラグ                   | 説明                                                                  | デフォルト |
| :----------------------- | :-------------------------------------------------------------------- | :--------- |
| `-u, --source-upload`    | `index.php` の代わりに `uploads.php`（Last uploads）を取得            | `false`    |
| `-s, --source <type>`    | 取得元エンドポイント: `database` または `uploads`                     | `database` |
| `-p, --platform <name>`  | プラットフォーム絞り込み                                              | `PLATFORM` |
| `-c, --cpu <name>`       | CPU 絞り込み                                                          | `CPU`      |
| `-b, --brand <name>`     | ブランド絞り込み（例: `Redmi`, `Samsung`）                            | `BRAND`    |
| `-k, --filter-key <key>` | 検索対象キー（`MODEL_NAME`, `MODEL`, `SOC`, `GPU`, `CAMERA` など）    | `KEY`      |
| `-f, --filter <text>`    | 検索キーワード                                                        | `""`       |
| `--model <value>`        | `model` クエリパラメーター（主に `uploads.php` 用）                   | —          |
| `--vendor <value>`       | `vendor` クエリパラメーター（主に `uploads.php` 用）                  | —          |
| `-m, --max-pages <n>`    | クロールする最大ページ数                                              | 全ページ   |
| `-l, --limit <n>`        | 詳細を取得する端末の最大件数                                          | 全件       |
| `-j, --concurrency <n>`  | `item.php` 詳細ページの最大同時リクエスト数                           | `8`        |
| `--timeout <ms>`         | 1 リクエストあたりのタイムアウト（ミリ秒）                            | `15000`    |
| `--retries <n>`          | 一時的な通信・HTTP エラー時のリトライ回数                             | `2`        |
| `-o, --output <file>`    | `stdout` の代わりに指定ファイルへ JSON を保存                         | `stdout`   |
| `-F, --filters`          | 利用可能なフィルター値（`platforms`, `cpus`, `brands`, `keys`）を出力 | `false`    |
| `-v, --verbose`          | `stderr` に詳細な進捗ログを出力                                       | `false`    |
| `-h, --help`             | ヘルプ（バージョン含む）を表示                                        | —          |
| `-V, --version`          | CLI バージョンを表示                                                  | —          |

## 出力形式

端末オブジェクトの JSON 配列を出力します。`item.php` の詳細情報に一覧テーブル専用列（`MODEM`、`ANDROID`、`reportsCount`、`reportsUrl`）が統合され、`</br>` 区切りの値（`CAMERA` や `OTHER` など）は複数要素ある場合に文字列配列へ正規化されます。

リトライ後も特定の `item.php` の取得に失敗した場合は、バッチ全体を中断せず、一覧テーブルから取得できた項目に加えて `"error"` フィールドを付与して出力します。

## 開発コマンド

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

## クレジット (Credits)

すべてのハードウェアデータは **andr7e** 氏によって開発・運営されている **Device Info HW**（`https://www.deviceinfohw.ru/`、© 2016–2026 Device Info HW）に帰属します。取得元のサーバーへ過度な負荷をかけないよう、適切な並列数（`-j`）でご利用ください。
