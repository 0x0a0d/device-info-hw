import { describe, expect, it } from "vitest";
import { crawlDevices } from "../src/crawler.js";
import type { CrawlOptions, FetchLike } from "../src/types.js";

function makeListPage(
  page: number,
  totalPages: number,
  ids: string[],
  source: "database" | "uploads",
): string {
  const endpoint = source === "uploads" ? "uploads.php" : "index.php";
  const rHeader = source === "database" ? "<th>R</th>" : "";
  const androidHeader = source === "uploads" ? "<th>ANDROID</th>" : "";
  const rows = ids
    .map((id) => {
      const rCell =
        source === "database"
          ? `<td><a href='uploads.php?model=M${id}&brand=Redmi&vendor=Xiaomi&platform=mt6878'>5</a></td>`
          : "";
      const androidCell = source === "uploads" ? "<td>16</td>" : "";
      return `<tr>
        <td>Xiaomi</td>
        <td>Redmi</td>
        <td><a href='item.php?item=${id}'>M${id}</a></td>
        ${rCell}
        <td>MOLY.${id}</td>
        ${androidCell}
        <td>36</td>
      </tr>`;
    })
    .join("\n");

  const pageLinks = Array.from({ length: totalPages }, (_, idx) => {
    const p = idx + 1;
    if (p === page) {
      return `<span class="pagecurrent">${p}</span>`;
    }
    return `<span class="pagelink"><a class='pagelink' href='${endpoint}?page=${p}'>${p}</a></span>`;
  }).join("");

  return `<html><body>
    <table class='table-striped tcommon'>
      <tr class="header"><th>MANUFACTURER</th><th>BRAND</th><th>MODEL</th>${rHeader}<th>MODEM</th>${androidHeader}<th>API</th></tr>
      ${rows}
    </table>
    ${pageLinks}
  </body></html>`;
}

function makeDetailPage(id: string): string {
  return `<html><body>
    <table class='table-striped tcommon'>
      <tr class="header"><th>KEY</th><th>VALUE</th></tr>
      <tr><td>MODEL</td><td>M${id}</td></tr>
      <tr><td>MODEL_NAME</td><td>Model ${id}</td></tr>
      <tr><td>SOC</td><td>Dimensity-${id}</td></tr>
    </table>
    <label name='ver'>Created by version 5.25.0-</label>
  </body></html>`;
}

const BASE_OPTIONS: CrawlOptions = {
  source: "database",
  brand: "Redmi",
  concurrency: 3,
  timeoutMs: 5000,
  retries: 2,
};

describe("crawlDevices", () => {
  it("crawls multiple pages, bounds detail concurrency, and merges list-only + detail fields", async () => {
    let activeDetails = 0;
    let maxActiveDetails = 0;

    const fetchImpl: FetchLike = async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith("index.php")) {
        const page = Number(parsed.searchParams.get("page") ?? "1");
        const ids = page === 1 ? ["101", "102", "103"] : ["104", "105"];
        return new Response(makeListPage(page, 2, ids, "database"), { status: 200 });
      }
      if (parsed.pathname.endsWith("item.php")) {
        const id = parsed.searchParams.get("item") ?? "";
        activeDetails += 1;
        maxActiveDetails = Math.max(maxActiveDetails, activeDetails);
        await new Promise((r) => setTimeout(r, 15));
        activeDetails -= 1;
        return new Response(makeDetailPage(id), { status: 200 });
      }
      return new Response("Not found", { status: 404 });
    };

    const records = await crawlDevices(BASE_OPTIONS, { fetchImpl, retryDelayMs: 1 });
    expect(maxActiveDetails).toBeGreaterThan(1);
    expect(maxActiveDetails).toBeLessThanOrEqual(3);
    expect(records.map((r) => r.id)).toEqual(["101", "102", "103", "104", "105"]);
    expect(records[0]).toMatchObject({
      id: "101",
      source: "database",
      reportsCount: 5,
      MODEM: "MOLY.101",
      MODEL_NAME: "Model 101",
      SOC: "Dimensity-101",
      appVersion: "5.25.0-",
    });
  });

  it("respects maxPages and limit and avoids unnecessary extra page fetches", async () => {
    const requestedUrls: string[] = [];
    const fetchImpl: FetchLike = async (url) => {
      requestedUrls.push(url);
      const parsed = new URL(url);
      if (parsed.pathname.endsWith("uploads.php")) {
        const page = Number(parsed.searchParams.get("page") ?? "1");
        return new Response(makeListPage(page, 5, [`${page}1`, `${page}2`], "uploads"), {
          status: 200,
        });
      }
      const id = parsed.searchParams.get("item") ?? "";
      return new Response(makeDetailPage(id), { status: 200 });
    };

    const records = await crawlDevices(
      { ...BASE_OPTIONS, source: "uploads", maxPages: 3, limit: 2 },
      { fetchImpl, retryDelayMs: 1 },
    );

    expect(records.map((r) => r.id)).toEqual(["11", "12"]);
    expect(records[0]?.ANDROID).toBe("16");
    // Page 1 already had 2 rows which satisfied limit=2, so pages 2 and 3 should not be fetched.
    const listRequests = requestedUrls.filter((u) => u.includes("uploads.php"));
    expect(listRequests).toHaveLength(1);
  });

  it("retries transient 503 errors and isolates permanent per-item failures", async () => {
    const attempts = new Map<string, number>();

    const fetchImpl: FetchLike = async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname.endsWith("index.php")) {
        return new Response(makeListPage(1, 1, ["201", "202"], "database"), { status: 200 });
      }
      const id = parsed.searchParams.get("item") ?? "";
      const count = (attempts.get(id) ?? 0) + 1;
      attempts.set(id, count);

      if (id === "201" && count === 1) {
        return new Response("Busy", { status: 503, statusText: "Service Unavailable" });
      }
      if (id === "202") {
        return new Response("Internal Error", { status: 500, statusText: "Internal Server Error" });
      }
      return new Response(makeDetailPage(id), { status: 200 });
    };

    const records = await crawlDevices(BASE_OPTIONS, { fetchImpl, retryDelayMs: 1 });
    expect(records).toHaveLength(2);
    expect(records[0]?.error).toBeUndefined();
    expect(records[0]?.SOC).toBe("Dimensity-201");
    expect(attempts.get("201")).toBe(2);

    expect(records[1]?.id).toBe("202");
    expect(records[1]?.MODEM).toBe("MOLY.202");
    expect(records[1]?.error).toContain("HTTP 500");
    expect(attempts.get("202")).toBe(3);
  });
});
