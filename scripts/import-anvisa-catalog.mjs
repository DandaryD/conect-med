#!/usr/bin/env node
// Importador idempotente do catálogo de medicamentos (Anvisa).
//
// Uso:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//   node scripts/import-anvisa-catalog.mjs --file medicamentos.csv \
//     --source-version anvisa-2026-12 [--encoding latin1] \
//     [--map '{"commercial_name":"NOME_COMERCIAL",...}']
//
// O CSV/JSON deve vir da fonte oficial (dados abertos/bulário Anvisa);
// este script NÃO inventa dados. Upsert por anvisa_registry em lotes;
// registros que somem da fonte devem ser desativados (is_active=false),
// nunca apagados, para não quebrar prescrições já emitidas.
// A chave service_role fica só no ambiente de quem importa (nunca no repo).

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function normalizeSearchText(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function parseCsv(text) {
  const delimiter = text.split("\n")[0]?.includes(";") ? ";" : ",";
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      if (row.some((value) => value.trim() !== "")) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field);
  if (row.some((value) => value.trim() !== "")) rows.push(row);
  if (rows.length === 0) return [];
  const headers = rows[0].map((header) => header.trim());
  return rows.slice(1).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, (values[index] ?? "").trim()])));
}

const DEFAULT_MAP = {
  anvisa_registry: "anvisa_registry",
  commercial_name: "commercial_name",
  active_ingredient: "active_ingredient",
  presentation: "presentation",
  manufacturer: "manufacturer",
  therapeutic_class: "therapeutic_class",
  recipe_type: "recipe_type",
  default_dosage_reference: "default_dosage_reference",
};

export function mapRecord(record, columnMap, sourceVersion) {
  const get = (field) => {
    const value = record[columnMap[field] ?? field];
    return value === undefined || value === null || String(value).trim() === ""
      ? null
      : String(value).trim();
  };
  const commercialName = get("commercial_name");
  const activeIngredient = get("active_ingredient");
  const presentation = get("presentation");
  if (!commercialName || !activeIngredient || !presentation) return null;
  const recipeType = get("recipe_type");
  return {
    anvisa_registry: get("anvisa_registry"),
    commercial_name: commercialName,
    active_ingredient: activeIngredient,
    presentation,
    manufacturer: get("manufacturer"),
    therapeutic_class: get("therapeutic_class"),
    recipe_type: ["simple", "antimicrobial", "special_control", "notification"].includes(recipeType)
      ? recipeType
      : "simple",
    default_dosage_reference: get("default_dosage_reference"),
    search_text: normalizeSearchText(`${commercialName} ${activeIngredient} ${presentation}`),
    is_active: true,
    source_version: sourceVersion,
    updated_at: new Date().toISOString(),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name) => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const file = option("file");
  const sourceVersion = option("source-version");
  if (!file || !sourceVersion) {
    console.error("Uso: --file <csv|json> --source-version <versão da carga>");
    process.exit(1);
  }
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente.");
    process.exit(1);
  }
  const encoding = option("encoding") === "latin1" ? "latin1" : "utf8";
  const raw = readFileSync(file, encoding);
  const records = file.toLowerCase().endsWith(".json") ? JSON.parse(raw) : parseCsv(raw);
  const columnMap = { ...DEFAULT_MAP, ...(option("map") ? JSON.parse(option("map")) : {}) };
  const mapped = records
    .map((record) => mapRecord(record, columnMap, sourceVersion))
    .filter(Boolean)
    .filter((record) => record.anvisa_registry);
  const skipped = records.length - mapped.length;
  console.log(`Registros: ${records.length} · válidos com registro Anvisa: ${mapped.length} · ignorados: ${skipped}`);

  const batchSize = 500;
  for (let start = 0; start < mapped.length; start += batchSize) {
    const batch = mapped.slice(start, start + batchSize);
    const response = await fetch(
      `${supabaseUrl}/rest/v1/medications_catalog?on_conflict=anvisa_registry`,
      {
        method: "POST",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify(batch),
      },
    );
    if (!response.ok) {
      console.error(`Lote ${start / batchSize + 1} falhou: ${response.status} ${await response.text()}`);
      process.exit(1);
    }
    console.log(`Lote ${start / batchSize + 1}: ${batch.length} registros`);
  }
  console.log("Importação concluída (idempotente por anvisa_registry).");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error); process.exit(1); });
}
