import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const COUNTIES_CSV_URL = "https://www.callthemap.com/results/data/2026/counties/GOV-TX.csv";
const COUNTIES_JSON_URL = "https://www.callthemap.com/results/data/2026/counties/GOV-TX.json";
const RACE_JSON_URL = "https://www.callthemap.com/results/data/2026/races/GOV-TX.json";

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), "..");
const DATA_DIR = path.join(ROOT, "data");
const DOCS_DIR = path.join(ROOT, "docs");
const RAW_CSV_PATH = path.join(DATA_DIR, "gov_tx_counties_2026.csv");
const META_JSON_PATH = path.join(DATA_DIR, "gov_tx_2026_meta.json");

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseCsv(text) {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim().split("\n");
  if (lines.length < 2) throw new Error("CSV contains fewer than 2 lines");
  const headers = parseCsvLine(lines[0]);
  const rows = lines.slice(1).map((line) => {
    const vals = parseCsvLine(line);
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = vals[i] ?? "";
    });
    return obj;
  });
  return { headers, rows };
}

function sha256(str) {
  return crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

function sqlLiteral(val) {
  if (val == null) return "NULL";
  return `'${String(val).replace(/'/g, "''")}'`;
}

function runMalloyyoSql(sql) {
  const cmd = process.platform === "win32" ? "malloyyo.cmd" : "malloyyo";
  execFileSync(cmd, ["sql"], {
    cwd: ROOT,
    input: sql,
    stdio: ["pipe", "inherit", "inherit"],
    shell: process.platform === "win32",
  });
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { "User-Agent": "texas-election-dashboard-refresh/1.0" } });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  }
  return res.text();
}

async function main() {
  const force = process.argv.includes("--force");
  const retrievedUtc = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  console.log("Fetching Call the Map 2026 Texas Governor data...");
  const [csvText, countiesJsonText, raceJsonText] = await Promise.all([
    fetchText(COUNTIES_CSV_URL),
    fetchText(COUNTIES_JSON_URL),
    fetchText(RACE_JSON_URL),
  ]);

  const countiesJson = JSON.parse(countiesJsonText);
  const raceJson = JSON.parse(raceJsonText);
  const { rows } = parseCsv(csvText);

  // Filter to Texas Governor county rows and validate strictly
  const txRows = rows.filter(
    (r) =>
      r.race_id === "GOV-TX" &&
      r.state === "TX" &&
      r.office === "Governor" &&
      r.place_kind === "county"
  );

  if (txRows.length !== 254) {
    throw new Error(`Expected 254 Texas county rows, got ${txRows.length}`);
  }

  const seenFips = new Set();
  const seenNames = new Set();
  let sumDem = 0;
  let sumRep = 0;
  let sumOther = 0;
  let sumTotal = 0;

  for (const r of txRows) {
    const fips = String(r.fips || "").trim().padStart(5, "0");
    if (!/^\d{5}$/.test(fips) || !fips.startsWith("48")) {
      throw new Error(`Invalid Texas FIPS code: ${r.fips}`);
    }
    if (seenFips.has(fips)) throw new Error(`Duplicate FIPS code: ${fips}`);
    seenFips.add(fips);

    const place = String(r.place || "").trim();
    if (!place) throw new Error(`Missing county name for FIPS ${fips}`);
    if (seenNames.has(place)) throw new Error(`Duplicate county name: ${place}`);
    seenNames.add(place);

    const votesA = Number(r.votes_a);
    const votesB = Number(r.votes_b);
    const votesOther = r.votes_other === "" ? 0 : Number(r.votes_other);
    const totalVotes = Number(r.total_votes);
    if (
      !Number.isFinite(votesA) ||
      !Number.isFinite(votesB) ||
      !Number.isFinite(votesOther) ||
      !Number.isFinite(totalVotes)
    ) {
      throw new Error(`Non-numeric vote count in county ${place} (${fips})`);
    }
    if (votesA + votesB + votesOther !== totalVotes) {
      throw new Error(
        `Vote sum mismatch in ${place} (${fips}): ${votesA} + ${votesB} + ${votesOther} != ${totalVotes}`
      );
    }

    let dem = 0;
    let rep = 0;
    if (r.party_a === "D") dem += votesA;
    else if (r.party_a === "R") rep += votesA;
    if (r.party_b === "D") dem += votesB;
    else if (r.party_b === "R") rep += votesB;
    if (r.party_a !== "D" && r.party_b !== "D") {
      throw new Error(`No Democratic party candidate found in ${place} (${fips})`);
    }
    if (r.party_a !== "R" && r.party_b !== "R") {
      throw new Error(`No Republican party candidate found in ${place} (${fips})`);
    }

    sumDem += dem;
    sumRep += rep;
    sumOther += votesOther;
    sumTotal += totalVotes;
  }

  // Extract race-level status and metadata from races/GOV-TX.json
  const raceCols = (raceJson.columns || []).map((c) => c.name);
  const raceRows = (raceJson.rows || []).map((arr) => {
    const obj = {};
    raceCols.forEach((name, idx) => {
      obj[name] = arr[idx];
    });
    return obj;
  });
  const winnerRow = raceRows.find((r) => r.outcome === "won") || raceRows[0] || {};
  const raceStatus = String(winnerRow.status || "counting");
  const calledUtc = String(winnerRow.called_utc || "");
  const countUpdatedUtc = String(
    countiesJson.last_updated_utc || winnerRow.count_updated_utc || txRows[0]?.count_updated_utc || ""
  );
  const sourceReadUtc = String(countiesJson.source_read_utc || winnerRow.source_read_utc || "");
  const sourceName = String((countiesJson.sources && countiesJson.sources[0]) || winnerRow.source || "Texas Secretary of State");
  const sourceUrl = String(winnerRow.source_url || COUNTIES_CSV_URL);

  const winnerName = String(winnerRow.candidate || "");
  const winnerParty = String(winnerRow.party || "");

  const normalizedCsv = csvText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trimEnd() + "\n";
  const csvSha256 = sha256(normalizedCsv);
  const dataSignature = sha256(
    JSON.stringify({
      csvSha256,
      raceStatus,
      winnerName,
      winnerParty,
      calledUtc,
      countUpdatedUtc,
      sourceReadUtc,
      sourceName,
      sourceUrl,
    })
  );

  let prevMeta = null;
  if (fs.existsSync(META_JSON_PATH)) {
    try {
      prevMeta = JSON.parse(fs.readFileSync(META_JSON_PATH, "utf8"));
    } catch {}
  }

  if (
    !force &&
    prevMeta &&
    prevMeta.data_signature === dataSignature &&
    fs.existsSync(RAW_CSV_PATH) &&
    fs.existsSync(path.join(DOCS_DIR, "county_2026_raw.parquet")) &&
    fs.existsSync(path.join(DOCS_DIR, "county_2026_clean.parquet")) &&
    fs.existsSync(path.join(DOCS_DIR, "county_2026_meta.parquet"))
  ) {
    console.log(
      `No upstream data change detected (signature ${dataSignature.slice(0, 12)}, count_updated_utc=${countUpdatedUtc}, status=${raceStatus}). Skipping file writes.`
    );
    return;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(DOCS_DIR, { recursive: true });
  fs.writeFileSync(RAW_CSV_PATH, normalizedCsv, "utf8");

  const metaObj = {
    source_csv_url: COUNTIES_CSV_URL,
    source_counties_json_url: COUNTIES_JSON_URL,
    source_race_json_url: RACE_JSON_URL,
    race_id: "GOV-TX",
    race_title: "Texas Governor",
    status: raceStatus,
    winner_name: String(winnerRow.candidate || ""),
    winner_party: String(winnerRow.party || ""),
    called_utc: calledUtc,
    count_updated_utc: countUpdatedUtc,
    source_read_utc: sourceReadUtc,
    retrieved_utc: retrievedUtc,
    source_name: sourceName,
    source_url: sourceUrl,
    county_count: txRows.length,
    total_votes: sumTotal,
    democratic_votes: sumDem,
    republican_votes: sumRep,
    votes_other: sumOther,
    csv_sha256: csvSha256,
    data_signature: dataSignature,
  };
  fs.writeFileSync(META_JSON_PATH, JSON.stringify(metaObj, null, 2) + "\n", "utf8");

  // 1. Export deterministic raw Parquet (exact Call the Map schema, sorted by fips)
  runMalloyyoSql(`
    COPY (
      SELECT
        CAST(race_id AS VARCHAR) AS race_id,
        CAST(state AS VARCHAR) AS state,
        CAST(office AS VARCHAR) AS office,
        CAST(place_kind AS VARCHAR) AS place_kind,
        LPAD(TRIM(CAST(fips AS VARCHAR)), 5, '0') AS fips,
        CAST(place AS VARCHAR) AS place,
        CAST(candidate_a AS VARCHAR) AS candidate_a,
        CAST(party_a AS VARCHAR) AS party_a,
        CAST(votes_a AS BIGINT) AS votes_a,
        CAST(candidate_b AS VARCHAR) AS candidate_b,
        CAST(party_b AS VARCHAR) AS party_b,
        CAST(votes_b AS BIGINT) AS votes_b,
        CAST(COALESCE(NULLIF(TRIM(votes_other), '')::BIGINT, 0) AS BIGINT) AS votes_other,
        CAST(total_votes AS BIGINT) AS total_votes,
        CAST(COALESCE(finished, '') AS VARCHAR) AS finished,
        CAST(count_updated_utc AS VARCHAR) AS count_updated_utc
      FROM read_csv('data/gov_tx_counties_2026.csv', header=true, all_varchar=true)
      WHERE race_id = 'GOV-TX'
        AND state = 'TX'
        AND office = 'Governor'
        AND place_kind = 'county'
      ORDER BY fips
    ) TO 'docs/county_2026_raw.parquet' (FORMAT parquet, COMPRESSION zstd);
  `);

  // 2. Export deterministic cleaned Parquet (identifying parties via party_a / party_b, preserving column names/types)
  runMalloyyoSql(`
    COPY (
      SELECT
        LPAD(TRIM(CAST(fips AS VARCHAR)), 5, '0') AS fips,
        CAST(place AS VARCHAR) AS county_name,
        CAST(CASE WHEN party_a = 'D' THEN votes_a WHEN party_b = 'D' THEN votes_b ELSE 0 END AS DOUBLE) AS democratic_votes,
        CAST(CASE WHEN party_a = 'R' THEN votes_a WHEN party_b = 'R' THEN votes_b ELSE 0 END AS DOUBLE) AS republican_votes,
        CAST(COALESCE(votes_other, 0) AS DOUBLE) AS votes_other,
        CAST(
          (CASE WHEN party_a = 'D' THEN votes_a WHEN party_b = 'D' THEN votes_b ELSE 0 END) +
          (CASE WHEN party_a = 'R' THEN votes_a WHEN party_b = 'R' THEN votes_b ELSE 0 END) +
          COALESCE(votes_other, 0)
        AS DOUBLE) AS total_votes,
        CAST(CASE WHEN party_a = 'D' THEN candidate_a WHEN party_b = 'D' THEN candidate_b ELSE '' END AS VARCHAR) AS democratic_candidate,
        CAST(CASE WHEN party_a = 'R' THEN candidate_a WHEN party_b = 'R' THEN candidate_b ELSE '' END AS VARCHAR) AS republican_candidate,
        CAST(COALESCE(finished, '') AS VARCHAR) AS finished,
        CAST(count_updated_utc AS VARCHAR) AS count_updated_utc
      FROM 'docs/county_2026_raw.parquet'
      ORDER BY fips
    ) TO 'docs/county_2026_clean.parquet' (FORMAT parquet, COMPRESSION zstd);
  `);

  // 3. Export 1-row metadata Parquet for the dashboard freshness & status indicator
  runMalloyyoSql(`
    COPY (
      SELECT
        ${sqlLiteral(metaObj.race_id)} AS race_id,
        ${sqlLiteral(metaObj.race_title)} AS race_title,
        ${sqlLiteral(metaObj.status)} AS status,
        ${sqlLiteral(metaObj.winner_name)} AS winner_name,
        ${sqlLiteral(metaObj.winner_party)} AS winner_party,
        ${sqlLiteral(metaObj.called_utc)} AS called_utc,
        ${sqlLiteral(metaObj.count_updated_utc)} AS count_updated_utc,
        ${sqlLiteral(metaObj.source_read_utc)} AS source_read_utc,
        ${sqlLiteral(metaObj.retrieved_utc)} AS retrieved_utc,
        ${sqlLiteral(metaObj.source_name)} AS source_name,
        ${sqlLiteral(metaObj.source_url)} AS source_url,
        ${metaObj.county_count}::BIGINT AS county_count
    ) TO 'docs/county_2026_meta.parquet' (FORMAT parquet, COMPRESSION zstd);
  `);

  console.log("Refreshed 2026 Call the Map data:", {
    counties: txRows.length,
    status: raceStatus,
    count_updated_utc: countUpdatedUtc,
    source_read_utc: sourceReadUtc,
    retrieved_utc: retrievedUtc,
    democratic_votes: sumDem,
    republican_votes: sumRep,
    votes_other: sumOther,
    total_votes: sumTotal,
  });
}

main().catch((err) => {
  console.error("REFRESH FAILED:", err);
  process.exit(1);
});
