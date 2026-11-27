import { describe, expect, it } from "vitest";
import { parseDetailPage, parseFilters, parseListPage } from "../src/parser.js";

const INDEX_PAGE_HTML = `<!doctype html>
<html lang="en">
<body>
<table class='table-striped tcommon'>
<tr class="header">
  <th>MANUFACTURER</th>
  <th>BRAND</th>
  <th>MODEL</th>
  <th>R</th>
  <th>PLATFORM</th>
  <th>MODEM</th>
  <th>API</th>
</tr>
<tr>
  <td>&nbspXiaomi</td>
  <td>&nbspRedmi</td>
  <td><a href='item.php?item=127578'>25080RABDG</a></td>
  <td><a href='uploads.php?model=25080RABDG&amp;brand=Redmi&amp;vendor=Xiaomi&amp;platform=mt6878'>12</a></td>
  <td>mt6878</td>
  <td>MOLY.NR17.R1.MP5</td>
  <td>36</td>
</tr>
</table>
<span class="pagelink"><a class='pagelink' href='index.php?page=1&amp;brand=Redmi'>&laquo;</a></span>
<span class="pagecurrent">1</span>
<span class="pagelink"><a class='pagelink' href='index.php?page=2&amp;brand=Redmi'>2</a></span>
<span class="pagelink"><a class='pagelink' href='index.php?page=2&amp;brand=Redmi'>&raquo;</a></span>
</body>
</html>`;

const UPLOADS_PAGE_HTML = `<!doctype html>
<html lang="en">
<body>
<table class='table-striped tcommon'>
<tr class="header">
  <th>MANUFACTURER</th>
  <th>BRAND</th>
  <th>MODEL</th>
  <th>PLATFORM</th>
  <th>OTHER</th>
  <th>MODEM</th>
  <th>ANDROID</th>
  <th>API</th>
</tr>
<tr>
  <td>Xiaomi</td>
  <td>Redmi</td>
  <td><a href='item.php?item=127578'>25080RABDG</a></td>
  <td>mt6878</td>
  <td>unk0a
 unk10
</td>
  <td>MOLY.NR17</td>
  <td>16</td>
  <td>36</td>
</tr>
</table>
<span class="pagelink"><a class='pagelink' href='uploads.php?page=1'>&laquo;</a></span>
<span class="pagecurrent">1</span>
<span class="pagelink"><a class='pagelink' href='uploads.php?page=4'>4</a></span>
</body>
</html>`;

const EMPTY_SEARCH_HTML = `<!doctype html>
<html lang="en">
<body>
<table class='table-striped tcommon'>
<tr class="header">
  <th>MANUFACTURER</th>
  <th>BRAND</th>
  <th>MODEL</th>
</tr>
</table>
<span class="pagelink"><a class='pagelink' href='index.php?page=1'>&laquo;</a></span>
<span class="pagelink"><a class='pagelink' href='index.php?page=0'>&raquo;</a></span>
</body>
</html>`;

const DETAIL_HTML = `<!doctype html>
<html lang="en">
<body>
<table class='table-striped tcommon'>
<tr class="header">
  <th>KEY</th>
  <th>VALUE</th>
</tr>
<tr>
  <td>MANUFACTURER</td>
  <td>Xiaomi</td>
</tr>
<tr>
  <td>MODEL_NAME</td>
  <td>REDMI Note 15 Pro 5G</td>
</tr>
<tr>
  <td>CAMERA</td>
  <td>s5khpe_aac_ii</br>ov20b_aac_ii</br>ov08f10_aac_ii</td>
</tr>
<tr>
  <td>TOUCHSCREEN</td>
  <td>NVT-ts </br></td>
</tr>
<tr>
  <td>SOC</td>
  <td>Dimensity 7400-Ultra</td>
</tr>
</table>
<label name='ver'>Created by version 5.25.0-</label>
</body>
</html>`;

describe("parseListPage", () => {
  it("parses index.php database rows, R reports link/count, and pagination", () => {
    const result = parseListPage(INDEX_PAGE_HTML, "database");
    expect(result.currentPage).toBe(1);
    expect(result.totalPages).toBe(2);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toEqual({
      id: "127578",
      url: "https://www.deviceinfohw.ru/devices/item.php?item=127578",
      reportsCount: 12,
      reportsUrl:
        "https://www.deviceinfohw.ru/devices/uploads.php?model=25080RABDG&brand=Redmi&vendor=Xiaomi&platform=mt6878",
      fields: {
        MANUFACTURER: "Xiaomi",
        BRAND: "Redmi",
        MODEL: "25080RABDG",
        PLATFORM: "mt6878",
        MODEM: "MOLY.NR17.R1.MP5",
        API: "36",
      },
    });
  });

  it("parses uploads.php columns including ANDROID and API", () => {
    const result = parseListPage(UPLOADS_PAGE_HTML, "uploads");
    expect(result.totalPages).toBe(4);
    expect(result.rows[0]?.fields).toEqual({
      MANUFACTURER: "Xiaomi",
      BRAND: "Redmi",
      MODEL: "25080RABDG",
      PLATFORM: "mt6878",
      OTHER: "unk0a unk10",
      MODEM: "MOLY.NR17",
      ANDROID: "16",
      API: "36",
    });
    expect(result.rows[0]?.reportsCount).toBeUndefined();
  });

  it("returns 0 totalPages and empty rows when search yields no items despite page=0 link", () => {
    const result = parseListPage(EMPTY_SEARCH_HTML, "database");
    expect(result.rows).toEqual([]);
    expect(result.totalPages).toBe(0);
  });
});

describe("parseDetailPage", () => {
  it("extracts key/value fields, splits </br> multi-values into arrays, and reads appVersion", () => {
    const detail = parseDetailPage(DETAIL_HTML);
    expect(detail.appVersion).toBe("5.25.0-");
    expect(detail.fields).toEqual({
      MANUFACTURER: "Xiaomi",
      MODEL_NAME: "REDMI Note 15 Pro 5G",
      CAMERA: ["s5khpe_aac_ii", "ov20b_aac_ii", "ov08f10_aac_ii"],
      TOUCHSCREEN: "NVT-ts",
      SOC: "Dimensity 7400-Ultra",
    });
  });
});

describe("parseFilters", () => {
  it("extracts platforms, cpus, brands, and keys while excluding default placeholders", () => {
    const html = `<html><body><form action='index.php'>
      <select name='platform'>
        <option selected value='PLATFORM'>PLATFORM</option>
        <option value='mt6878'>mt6878</option>
        <option value='qcom'>qcom</option>
      </select>
      <select name='cpu'>
        <option value='CPU'>CPU</option>
        <option value='MT6878V_B/TZA'>MT6878V_B/TZA</option>
      </select>
      <select name='brand'>
        <option value='BRAND'>BRAND</option>
        <option value='Redmi'>Redmi</option>
        <option value='Xiaomi'>Xiaomi</option>
      </select>
      <select name='filter_key'>
        <option value='KEY'>KEY</option>
        <option value='MODEL_NAME'>MODEL_NAME</option>
        <option value='SOC'>SOC</option>
      </select>
    </form></body></html>`;

    expect(parseFilters(html)).toEqual({
      platforms: ["mt6878", "qcom"],
      cpus: ["MT6878V_B/TZA"],
      brands: ["Redmi", "Xiaomi"],
      keys: ["MODEL_NAME", "SOC"],
    });
  });
});
