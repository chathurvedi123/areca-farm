require("dotenv").config();
process.env.DATASET_PATH ||= "D:\\dataset for areca\\dataset.xlsx";
const dataset = require("../services/dataset");
const { rebuildModelCache } = require("../services/modelCache");

async function main() {
  const built = await dataset.buildPrebuilt();
  const cache = await rebuildModelCache(built.builtAt);
  console.log(`✅ Saved ${cache.models} model entries from ${cache.rows} price rows to ${cache.file}`);
}

main().catch((error) => {
  console.error("LSTM model cache build failed:", error.message);
  process.exitCode = 1;
});
