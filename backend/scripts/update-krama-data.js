// Fetch Karnataka's public Date Wise Report for arecanut, append new rows to
// the local workbook, rebuild the deployed snapshot, and push it to GitHub.
// The scheduled wrapper runs this once each evening after market reporting.
const path = require("path");
const { execFileSync } = require("child_process");

process.env.DATASET_PATH ||= "D:\\dataset for areca\\dataset.xlsx";
const dataset = require("../services/dataset");
const { rebuildModelCache } = require("../services/modelCache");

const REPORT_URL = "https://krama.karnataka.gov.in/reports/DateWiseReport";
const FORM = {
  month: "_ctl0:MainContent:ddlmonth",
  year: "_ctl0:MainContent:ddlyear",
  commodity: "_ctl0:MainContent:ddlcommodity",
  market: "_ctl0:MainContent:ddlmarket",
  report: "_ctl0:MainContent:viewreport",
};

function decodeHtml(value) {
  return String(value || "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function cleanCell(html) {
  return decodeHtml(String(html || "").replace(/<br\s*\/?\s*>/gi, " ").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ").trim();
}

function attr(tag, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = tag.match(new RegExp(`\\b${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return decodeHtml(match ? (match[1] ?? match[2] ?? match[3] ?? "") : "");
}

function selectedValue(html, controlName, wantedText) {
  const selectRe = /<select\b[^>]*>[\s\S]*?<\/select>/gi;
  let select;
  while ((select = selectRe.exec(html))) {
    if (attr(select[0].slice(0, select[0].indexOf(">") + 1), "name") !== controlName) continue;
    const optionRe = /<option\b[^>]*>([\s\S]*?)<\/option>/gi;
    let option;
    while ((option = optionRe.exec(select[0]))) {
      if (cleanCell(option[1]).toUpperCase() === wantedText.toUpperCase()) {
        const value = attr(option[0].slice(0, option[0].indexOf(">") + 1), "value");
        if (value) return value;
      }
    }
  }
  throw new Error(`Could not find ${wantedText} in ${controlName}`);
}

function formFields(html) {
  const fields = {};
  for (const match of html.matchAll(/<input\b[^>]*>/gi)) {
    const tag = match[0];
    if (attr(tag, "type").toLowerCase() !== "hidden") continue;
    const name = attr(tag, "name");
    if (name) fields[name] = attr(tag, "value");
  }
  fields.__LASTFOCUS = "";
  fields.__EVENTTARGET = "";
  fields.__EVENTARGUMENT = "";
  return fields;
}

function cookieHeader(response, jar) {
  let cookies = [];
  if (typeof response.headers.getSetCookie === "function") cookies = response.headers.getSetCookie();
  else {
    const combined = response.headers.get("set-cookie") || "";
    cookies = combined.split(/,(?=\s*[^;,\s]+=)/g);
  }
  for (const cookie of cookies) {
    const pair = cookie.split(";", 1)[0].trim();
    const equals = pair.indexOf("=");
    if (equals > 0) jar.set(pair.slice(0, equals), pair.slice(equals + 1));
  }
  return [...jar].map(([key, value]) => `${key}=${value}`).join("; ");
}

async function request(url, options, jar) {
  const cookie = [...jar].map(([key, value]) => `${key}=${value}`).join("; ");
  const headers = {
    "User-Agent": "ArecaFarmPriceUpdater/1.0 (public Karnataka market report)",
    Accept: "text/html,application/xhtml+xml",
    ...(cookie ? { Cookie: cookie } : {}),
    ...(options.headers || {}),
  };
  const response = await fetch(url, { ...options, headers, signal: AbortSignal.timeout(60000) });
  cookieHeader(response, jar);
  if (!response.ok) throw new Error(`Karnataka report returned HTTP ${response.status}`);
  return response;
}

function parseReport(html, expectedMonth, expectedYear) {
  const title = html.match(/<span\b[^>]*id=["']_ctl0_MainContent_lbl_reportname["'][^>]*>([\s\S]*?)<\/span>/i);
  if (!title || !/commodity\s+ARECANUT/i.test(cleanCell(title[1]))) {
    throw new Error("The Karnataka page did not return the ARECANUT report");
  }

  const table = html.match(/<table\b[^>]*id=["']_ctl0_MainContent_gv["'][^>]*>([\s\S]*?)<\/table>/i);
  if (!table) throw new Error("The Karnataka report table was missing");

  const rows = [];
  let currentMarket = "";
  let currentDistrict = "";
  for (const rowMatch of table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...rowMatch[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => cleanCell(m[1]));
    if (cells.length < 10 || !/^\d{2}\/\d{2}\/\d{4}$/.test(cells[1] || "")) continue;
    if (cells[0]) currentMarket = cells[0];
    if (cells[9]) currentDistrict = cells[9];

    const date = dataset.parseDate(cells[1]);
    const variety = cells[2];
    const min = dataset.parsePrice(cells[6]);
    const max = dataset.parsePrice(cells[7]);
    const avg = dataset.parsePrice(cells[8]);
    if (!date || !currentMarket || !currentDistrict || !variety || /husk/i.test(variety)) continue;
    if (!date.startsWith(`${expectedYear}-${String(expectedMonth).padStart(2, "0")}-`)) continue;
    if (![min, max, avg].every((v) => Number.isFinite(v) && v >= 1000 && v <= 300000)) continue;
    rows.push([
      date,
      dataset.districtFor(currentDistrict, currentMarket),
      currentMarket,
      dataset.normVariety(variety),
      Math.min(min, max),
      Math.max(min, max),
      avg,
      currentDistrict,
      true,
    ]);
  }
  if (!rows.length) throw new Error(`The Karnataka report contained no valid arecanut prices for ${expectedYear}-${expectedMonth}`);
  return rows;
}

async function fetchMonth(year, month) {
  const jar = new Map();
  const initialResponse = await request(REPORT_URL, { method: "GET" }, jar);
  const initialHtml = await initialResponse.text();
  const fields = formFields(initialHtml);
  fields[FORM.month] = selectedValue(initialHtml, FORM.month, new Date(year, month - 1, 1).toLocaleString("en-US", { month: "long" }).toUpperCase());
  fields[FORM.year] = selectedValue(initialHtml, FORM.year, String(year));
  fields[FORM.commodity] = selectedValue(initialHtml, FORM.commodity, "ARECANUT");
  fields[FORM.market] = selectedValue(initialHtml, FORM.market, "AllMarkets");
  fields[FORM.report] = "View Report";

  const response = await request(REPORT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Referer: REPORT_URL,
    },
    body: new URLSearchParams(fields).toString(),
  }, jar);
  return parseReport(await response.text(), month, year);
}

function monthAndYear(offset, now) {
  const date = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

async function main() {
  const now = new Date();
  const requests = [monthAndYear(-1, now), monthAndYear(0, now)];
  const allRows = [];
  for (const { year, month } of requests) {
    const rows = await fetchMonth(year, month);
    allRows.push(...rows);
    console.log(`Fetched ${rows.length} report rows for ${year}-${String(month).padStart(2, "0")}`);
  }

  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
  const eligibleRows = allRows.filter((row) => row[0] <= istToday);
  if (process.argv.includes("--dry-run")) {
    const dates = eligibleRows.map((row) => row[0]).sort();
    console.log(`Dry run: ${eligibleRows.length} eligible rows, ${dates[0]} through ${dates[dates.length - 1]}`);
    return;
  }
  const added = await dataset.appendRows(eligibleRows);
  console.log(`Added ${added} new rows to ${process.env.DATASET_PATH}`);
  if (!added) {
    console.log("No new data to publish.");
    return;
  }

  const built = await dataset.buildPrebuilt();
  console.log(`Rebuilt deployed snapshot: ${built.rows} rows`);
  const modelCache = await rebuildModelCache(built.builtAt);
  console.log(`Rebuilt ${modelCache.models} cached LSTM/trend model entries`);

  const repoRoot = path.resolve(__dirname, "../..");
  const priceFile = path.join(repoRoot, "backend", "data", "prices.json");
  execFileSync("git", ["add", "--", priceFile], { cwd: repoRoot, stdio: "inherit" });
  execFileSync("git", ["add", "--", path.join(repoRoot, "backend", "data", "lstm-models.json")], { cwd: repoRoot, stdio: "inherit" });
  try {
    execFileSync("git", ["commit", "-m", `Update arecanut prices ${istToday}`], { cwd: repoRoot, stdio: "inherit" });
  } catch (error) {
    throw new Error(`Could not commit the updated price snapshot: ${error.message}`);
  }
  execFileSync("git", ["push", "origin", "main"], { cwd: repoRoot, stdio: "inherit" });
  console.log("Pushed the updated snapshot; Render will deploy it from main.");
}

main().catch((error) => {
  console.error("Karnataka arecanut update failed:", error.message);
  process.exitCode = 1;
});
