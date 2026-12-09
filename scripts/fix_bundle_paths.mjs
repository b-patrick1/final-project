import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");
const DOCS_DIR = path.join(ROOT, "docs");
const MODEL_FILES_PATH = path.join(DOCS_DIR, "assets", "model-files.js");
const DASH_HTML_PATH = path.join(DOCS_DIR, "texas_election_dashboard.html");

// Normalize Windows backslashes in generated HTML entryFile if built on Windows
if (fs.existsSync(DASH_HTML_PATH)) {
  const html = fs.readFileSync(DASH_HTML_PATH, "utf8").replace(
    '"entryFile":"dashboards\\\\texas_election_dashboard.malloy"',
    '"entryFile":"dashboards/texas_election_dashboard.malloy"'
  );
  fs.writeFileSync(DASH_HTML_PATH, html, "utf8");
}

// Ensure model-files.js drops any local skills/ models and registers every Parquet table in docs/
if (fs.existsSync(MODEL_FILES_PATH)) {
  const txt = fs.readFileSync(MODEL_FILES_PATH, "utf8");
  const match = txt.match(/^window\.__MODEL_FILES__\s*=\s*(\{.*\});/m);
  if (!match) throw new Error("Could not find window.__MODEL_FILES__ in docs/assets/model-files.js");
  const mf = JSON.parse(match[1]);
  const cleanMf = {};
  for (const [k, v] of Object.entries(mf)) {
    if (!k.startsWith("file:///skills/")) {
      cleanMf[k] = v;
    }
  }

  const parquetFiles = fs
    .readdirSync(DOCS_DIR)
    .filter((f) => f.endsWith(".parquet"))
    .sort();
  const tableFiles = {};
  for (const f of parquetFiles) {
    tableFiles[`docs/${f}`] = `./${f}`;
  }

  const out =
    `window.__MODEL_FILES__ = ${JSON.stringify(cleanMf)};\n` +
    `window.__TABLE_FILES__ = ${JSON.stringify(tableFiles)};\n`;
  fs.writeFileSync(MODEL_FILES_PATH, out, "utf8");
  console.log("Normalized bundle paths:", {
    models: Object.keys(cleanMf),
    tables: Object.keys(tableFiles),
  });
}
