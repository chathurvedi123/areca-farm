const fs = require("fs");
const path = require("path");
const dataset = require("./dataset");
const predictor = require("./predictor");

const MODEL_CACHE_PATH = path.join(__dirname, "..", "data", "lstm-models.json");

async function rebuildModelCache(dataBuiltAt) {
  const { rows } = await dataset.loadRows();
  if (!rows.length) throw new Error("No price rows are available for LSTM training");
  const store = predictor.buildStore(rows);
  const models = predictor.exportModelCache(store);
  const artifact = { dataBuiltAt, rows: rows.length, models };
  fs.writeFileSync(MODEL_CACHE_PATH, JSON.stringify(artifact));
  return { file: MODEL_CACHE_PATH, rows: rows.length, models: Object.keys(models).length };
}

module.exports = { rebuildModelCache };
