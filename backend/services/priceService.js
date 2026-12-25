// ============================================================
// services/priceService.js
// PURPOSE: Glue. Loads the dataset once, trains the models once,
//          keeps them in memory, and can refresh from the web.
// ============================================================
const dataset = require("./dataset");
const predictor = require("./predictor");
const scraper = require("./scraper");
const fs = require("fs");
const path = require("path");

const MODEL_CACHE_PATH = path.join(__dirname, "..", "data", "lstm-models.json");

let store = null;
let dataRows = [];
let refreshing = false;
let state = { ready: false, loading: false, error: null };

const rowKey = (row) => [row[0], row[1], String(row[2] || "").trim().toLowerCase(), String(row[3] || "").trim().toLowerCase()].join("|");

function applyRows(rows, details = {}, modelCache = null) {
  dataRows = rows;
  store = predictor.buildStore(dataRows, modelCache);
  const dates = dataRows.map((r) => r[0]).sort();
  state = {
    ...state,
    ready: true, loading: false, error: null,
    rows: dataRows.length,
    firstDate: dates[0], lastDate: dates[dates.length - 1],
    districtsWithData: store.districts.size,
    seriesTrained: store.series.size,
    ...details,
  };
}

async function init() {
  state = { ready: false, loading: true, error: null };
  const t0 = Date.now();
  try {
    const { rows, file, fromCache, prebuilt, builtAt } = await dataset.loadRows();
    const tLoad = Date.now() - t0;
    let modelCache = null;
    if (prebuilt && builtAt && fs.existsSync(MODEL_CACHE_PATH)) {
      try {
        const artifact = JSON.parse(fs.readFileSync(MODEL_CACHE_PATH, "utf8"));
        if (artifact.dataBuiltAt === builtAt && artifact.models) modelCache = artifact.models;
      } catch (e) {
        console.warn("⚠️ LSTM model cache could not be read:", e.message);
      }
    }
    state = { ...state, file, fromCache, prebuilt: !!prebuilt, builtAt, modelCacheLoaded: !!modelCache, loadMs: tLoad, totalMs: Date.now() - t0 };
    applyRows(rows, {}, modelCache);
    console.log(
      `📊 Dataset ready: ${rows.length} rows (${state.firstDate} → ${state.lastDate}), ` +
      `${store.districts.size} districts, ${store.series.size} models trained in ${state.totalMs} ms` +
      (fromCache ? " (cache)" : "")
    );
  } catch (e) {
    state = { ready: false, loading: false, error: e.message };
    console.error("❌ Dataset error:", e.message);
  }
  return state;
}

async function refresh() {
  if (refreshing) return { busy: true };
  refreshing = true;
  try {
    const { rows, errors } = await scraper.fetchLatest();
    let added = 0;
    if (rows.length && state.prebuilt) {
      const merged = new Map(dataRows.map((row) => [rowKey(row), row]));
      for (const row of rows) {
        const key = rowKey(row);
        const previous = merged.get(key);
        if (!previous || JSON.stringify(previous) !== JSON.stringify(row)) added++;
        merged.set(key, row);
      }
      if (added > 0) applyRows([...merged.values()].sort((a, b) => a[0].localeCompare(b[0])));
    } else if (rows.length) {
      added = await dataset.appendRows(rows);
      if (added > 0) await init(); // retrain with the new rows
    }
    state = {
      ...state,
      lastRefreshAt: new Date().toISOString(),
      lastRefreshError: errors.length ? errors.join("; ") : null,
    };
    return { fetched: rows.length, added, errors, lastDate: state.lastDate };
  } finally {
    refreshing = false;
  }
}

function startAutoUpdate() {
  if (process.env.AUTO_UPDATE === "false") return;
  if (!process.env.DATA_GOV_API_KEY && process.env.USE_COMMODITYONLINE !== "true") {
    console.log("ℹ️  Auto update is off (add DATA_GOV_API_KEY to backend/.env to enable it)");
    return;
  }
  const run = () => refresh().then((r) => console.log("🔄 Auto update:", JSON.stringify(r))).catch((e) => console.log("🔄 Auto update failed:", e.message));
  setTimeout(run, 20000);
  setInterval(run, 6 * 60 * 60 * 1000);
}

module.exports = {
  init, refresh, startAutoUpdate,
  isReady: () => state.ready,
  status: () => ({ ...state, refreshing }),
  districts: () => predictor.listDistricts(store),
  predict: (district, variety, days, market) => predictor.predictFor(store, district, variety, days, market),
};
