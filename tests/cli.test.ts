import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseCliArgs, runCli } from "../src/cli.js";
import { buildSearchUrl } from "../src/url.js";

describe("parseCliArgs and buildSearchUrl", () => {
  it("defaults to database (index.php) with concurrency=8", () => {
    const opts = parseCliArgs(["-b", "Redmi", "-k", "MODEL_NAME", "-f", "redmi note 15"]);
    expect(opts.source).toBe("database");
    expect(opts.concurrency).toBe(8);
    expect(buildSearchUrl(opts, 1)).toBe(
      "https://www.deviceinfohw.ru/devices/index.php?platform=PLATFORM&cpu=CPU&brand=Redmi&filter_key=MODEL_NAME&filter=redmi+note+15&submit=",
    );
  });

  it("switches to uploads.php with -u/--source-upload and supports pagination", () => {
    const opts = parseCliArgs([
      "-u",
      "-p",
      "mt6878",
      "-c",
      "MT6878V",
      "-j",
      "12",
      "-m",
      "3",
      "-l",
      "20",
    ]);
    expect(opts.source).toBe("uploads");
    expect(opts.concurrency).toBe(12);
    expect(opts.maxPages).toBe(3);
    expect(opts.limit).toBe(20);
    expect(buildSearchUrl(opts, 2)).toBe(
      "https://www.deviceinfohw.ru/devices/uploads.php?page=2&platform=mt6878&cpu=MT6878V&brand=BRAND&filter_key=KEY&filter=&submit=",
    );
  });

  it("rejects positional arguments, conflicting source flags, and invalid integers", () => {
    expect(() => parseCliArgs(["https://www.deviceinfohw.ru/devices/uploads.php"])).toThrow(
      /positional argument/i,
    );
    expect(() => parseCliArgs(["-u", "-s", "database"])).toThrow(/Conflicting flags/i);
    expect(() => parseCliArgs(["-j", "0"])).toThrow(/--concurrency/i);
    expect(() => parseCliArgs(["-s", "invalid"])).toThrow(/--source/i);
  });
});

describe("runCli", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    vi.unstubAllGlobals();
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("prints help text (including version) and exits 0 for -h, empty args, or verbose-only args without fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    for (const args of [["-h"], [], ["-v"], ["--verbose"]]) {
      let out = "";
      let err = "";
      const code = await runCli(args, {
        stdout: (t) => {
          out += t;
        },
        stderr: (t) => {
          err += t;
        },
      });
      expect(code).toBe(0);
      expect(out).toMatch(/device-info-hw v\d+\.\d+\.\d+/);
      expect(out).toContain("Usage: device-info-hw");
      expect(out).toContain("--source-upload");
      expect(out).toContain("--verbose");
      expect(out).toContain("--output");
      expect(err).toBe("");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("prints CLI version and exits 0 for -V/--version", async () => {
    let out = "";
    let err = "";
    const code = await runCli(["-V"], {
      stdout: (t) => {
        out += t;
      },
      stderr: (t) => {
        err += t;
      },
    });
    expect(code).toBe(0);
    expect(out.trim()).toMatch(/^\d+\.\d+\.\d+/);
    expect(err).toBe("");
  });

  it("outputs only result quietly by default, and logs progress to stderr with -v/--verbose", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dihw-"));
    tempDirs.push(dir);
    const outFile = join(dir, "nested", "devices.json");

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("index.php")) {
        return new Response(
          `<html><body><table class='table-striped'>
            <tr class='header'><th>BRAND</th><th>MODEL</th><th>R</th></tr>
            <tr><td>Redmi</td><td><a href='item.php?item=99'>25080RABDG</a></td><td><a href='uploads.php?model=25080RABDG'>7</a></td></tr>
          </table><span class='pagecurrent'>1</span></body></html>`,
          { status: 200 },
        );
      }
      return new Response(
        `<html><body><table class='table-striped'>
          <tr class='header'><th>KEY</th><th>VALUE</th></tr>
          <tr><td>SOC</td><td>Dimensity 7400-Ultra</td></tr>
        </table></body></html>`,
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    // Default (quiet): no stderr logs when outputting to stdout or -o file
    let outQuiet = "";
    let errQuiet = "";
    const quietCode = await runCli(["-b", "Redmi"], {
      stdout: (t) => {
        outQuiet += t;
      },
      stderr: (t) => {
        errQuiet += t;
      },
    });
    expect(quietCode).toBe(0);
    expect(errQuiet).toBe("");
    expect(JSON.parse(outQuiet)).toHaveLength(1);

    // Verbose (-v): emits detailed progress to stderr and writes -o file
    let outVerbose = "";
    let errVerbose = "";
    const verboseCode = await runCli(["-b", "Redmi", "-v", "-o", outFile], {
      stdout: (t) => {
        outVerbose += t;
      },
      stderr: (t) => {
        errVerbose += t;
      },
    });

    expect(verboseCode).toBe(0);
    expect(outVerbose).toBe("");
    expect(errVerbose).toContain("Crawling database");
    expect(errVerbose).toContain("[list] page 1/1");
    expect(errVerbose).toContain("[detail] 1/1");
    expect(errVerbose).toContain("Saved 1 device(s)");

    const written = JSON.parse(await readFile(outFile, "utf8")) as Array<Record<string, unknown>>;
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({
      id: "99",
      source: "database",
      reportsCount: 7,
      SOC: "Dimensity 7400-Ultra",
    });
  });

  it("outputs available filter values with -F/--filters", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      expect(url).toBe("https://www.deviceinfohw.ru/devices/uploads.php");
      return new Response(
        `<html><body><form>
          <select name='platform'><option value='PLATFORM'>PLATFORM</option><option value='qcom'>qcom</option></select>
          <select name='cpu'><option value='CPU'>CPU</option><option value='SM8750'>SM8750</option></select>
          <select name='brand'><option value='BRAND'>BRAND</option><option value='Redmi'>Redmi</option></select>
          <select name='filter_key'><option value='KEY'>KEY</option><option value='MODEL_NAME'>MODEL_NAME</option></select>
        </form></body></html>`,
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    let out = "";
    let err = "";
    const code = await runCli(["-F", "-u"], {
      stdout: (t) => {
        out += t;
      },
      stderr: (t) => {
        err += t;
      },
    });

    expect(code).toBe(0);
    expect(err).toBe("");
    expect(JSON.parse(out)).toEqual({
      source: "uploads",
      url: "https://www.deviceinfohw.ru/devices/uploads.php",
      platforms: ["qcom"],
      cpus: ["SM8750"],
      brands: ["Redmi"],
      keys: ["MODEL_NAME"],
    });
  });
});
