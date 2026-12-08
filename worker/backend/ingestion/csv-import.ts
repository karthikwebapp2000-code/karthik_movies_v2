import type { ExternalTheatreRecord } from "./openstreetmap.ts";

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses operator-submitted or open-data CSV into staged theatre records.
 * Expected header columns: name,address,state,city,area,latitude,longitude,screens,operator
 */
export function parseTheatreCsv(csvText: string): ExternalTheatreRecord[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const records: ExternalTheatreRecord[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? "";
    });

    if (!row.name) continue;
    const lat = row.latitude ? Number(row.latitude) : undefined;
    const lng = row.longitude ? Number(row.longitude) : undefined;
    const screens = row.screens ? Math.max(1, Math.floor(Number(row.screens) || 1)) : 1;

    records.push({
      sourceRecordId: `csv-row-${i}`,
      name: row.name,
      address: row.address || row.name,
      area: row.area || undefined,
      cityName: row.city || undefined,
      stateName: row.state || undefined,
      latitude: Number.isFinite(lat) ? lat : undefined,
      longitude: Number.isFinite(lng) ? lng : undefined,
      operatorName: row.operator || undefined,
      screenCount: screens,
      tags: { name: row.name, screens: String(screens), operator: row.operator },
      rawPayload: row,
    });
  }

  return records;
}
