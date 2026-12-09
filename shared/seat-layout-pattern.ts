import { z } from "zod";

export const TIER_ELEVATIONS = ["upper", "lower"] as const;
export type TierElevation = (typeof TIER_ELEVATIONS)[number];

export const NUMBERING_DIRECTIONS = ["ltr", "rtl"] as const;
export type NumberingDirection = (typeof NUMBERING_DIRECTIONS)[number];

export const SEAT_CATEGORIES = [
  "REGULAR",
  "PREMIUM",
  "RECLINER",
  "VIP",
  "COUPLE",
  "WHEELCHAIR",
] as const;
export type SeatCategory = (typeof SEAT_CATEGORIES)[number];

export interface MultiTierRow {
  rowLabel: string;
  seats: (number | null)[];
}

export interface MultiTierSection {
  name: string;
  elevation: TierElevation;
  rows: MultiTierRow[];
}

export interface MultiTierSeatLayout {
  screenName: string;
  screenPosition: string;
  numberingDirection: NumberingDirection;
  tiers: MultiTierSection[];
}

export const multiTierRowSchema = z.object({
  rowLabel: z.string().trim().min(1).max(6),
  seats: z.array(z.number().int().positive().nullable()).min(1).max(60),
});

export const multiTierSectionSchema = z.object({
  name: z.string().trim().min(1).max(60),
  elevation: z.enum(TIER_ELEVATIONS),
  rows: z.array(multiTierRowSchema).min(1).max(40),
});

export const multiTierSeatLayoutSchema = z.object({
  screenName: z.string().trim().min(1).max(60),
  screenPosition: z.string().trim().min(1).max(20).default("front"),
  numberingDirection: z.enum(NUMBERING_DIRECTIONS).default("ltr"),
  tiers: z.array(multiTierSectionSchema).min(1).max(10),
});

export const bulkImportScreensSchema = z.object({
  theatreId: z.string().trim().min(1).optional(),
  screens: z
    .array(
      multiTierSeatLayoutSchema.extend({
        screenType: z.enum(["2D", "3D", "IMAX", "4DX", "DOLBY_ATMOS"]).optional(),
        orientation: z.enum(["FRONT_SCREEN", "REAR_SCREEN"]).optional(),
      })
    )
    .min(1)
    .max(30),
});

export type BulkImportScreensInput = z.infer<typeof bulkImportScreensSchema>;

export interface IndianCinemaPreset {
  id: string;
  label: string;
  screenName: string;
  screenPosition: string;
  numberingDirection: NumberingDirection;
  screenType: "2D" | "3D" | "IMAX" | "4DX" | "DOLBY_ATMOS";
  pattern: string;
}

export const INDIAN_CINEMA_PRESETS: IndianCinemaPreset[] = [
  {
    id: "tn-single-balcony",
    label: "TN Single Screen with Balcony",
    screenName: "Screen 1",
    screenPosition: "front",
    numberingDirection: "ltr",
    screenType: "2D",
    pattern: `[Balcony - Recliner | upper]
P: XXXXX__XXXXX
O: XXXXX__XXXXX

[Balcony | upper]
N: XXXXXX__XXXXXX
M: XXXXXX__XXXXXX
L: XXXXXX__XXXXXX

[First Class | lower]
K: XXXXXXX__XXXXXXX
J: XXXXXXX__XXXXXXX
H: XXXXXXX__XXXXXXX
G: XXXXXXX__XXXXXXX
F: XXXXXXX__XXXXXXX
E: XXXXXXX__XXXXXXX

[Second Class | lower]
D: XXXXXX__XXXXXX
C: XXXXXX__XXXXXX
B: XXXXXX__XXXXXX
A: ____XXXXXX____`,
  },
  {
    id: "standard-multiplex",
    label: "Standard Multiplex Audi",
    screenName: "Audi 1",
    screenPosition: "front",
    numberingDirection: "ltr",
    screenType: "DOLBY_ATMOS",
    pattern: `[Platinum Recliner | upper]
L: XXXX__XXXX
K: XXXX__XXXX

[Gold Executive | lower]
J: XXX__XXXXXX__XXX
H: XXX__XXXXXX__XXX
G: XXX__XXXXXX__XXX
F: XXX__XXXXXX__XXX
E: XXX__XXXXXX__XXX

[Classic | lower]
D: XXX__XXXXXX__XXX
C: XXX__XXXXXX__XXX
B: __XXXXXXXXXX__
A: __XXXXXXXXXX__`,
  },
  {
    id: "large-imax-plf",
    label: "Large IMAX / PLF Hall",
    screenName: "IMAX Screen",
    screenPosition: "front",
    numberingDirection: "ltr",
    screenType: "IMAX",
    pattern: `[IMAX Signature | upper]
R: XXXX__XXXXXXXXXX__XXXX
Q: XXXX__XXXXXXXXXX__XXXX
P: XXXX__XXXXXXXXXX__XXXX
N: XXXX__XXXXXXXXXX__XXXX

[Prime Arena | lower]
M: XXXXX__XXXXXXXXXXXX__XXXXX
L: XXXXX__XXXXXXXXXXXX__XXXXX
K: XXXXX__XXXXXXXXXXXX__XXXXX
J: XXXXX__XXXXXXXXXXXX__XXXXX
H: XXXXX__XXXXXXXXXXXX__XXXXX
G: XXXXX__XXXXXXXXXXXX__XXXXX
F: XXXXX__XXXXXXXXXXXX__XXXXX
E: XXXXX__XXXXXXXXXXXX__XXXXX
D: ____XXXXXXXXXXXXXX____
C: ____XXXXXXXXXXXXXX____`,
  },
  {
    id: "small-boutique",
    label: "Small Boutique Screen",
    screenName: "Boutique 1",
    screenPosition: "front",
    numberingDirection: "ltr",
    screenType: "2D",
    pattern: `[Lounge Recliners | upper]
F: XXX__XXX
E: XXX__XXX

[Boutique Rows | lower]
D: XXXX__XXXX
C: XXXX__XXXX
B: XXXX__XXXX
A: _XXXXXXXX_`,
  },
];

function inferElevation(name: string): TierElevation {
  const lower = name.toLowerCase();
  if (
    lower.includes("upper") ||
    lower.includes("balcony") ||
    lower.includes("recliner") ||
    lower.includes("dress") ||
    lower.includes("platinum") ||
    lower.includes("signature") ||
    lower.includes("lounge")
  ) {
    return "upper";
  }
  return "lower";
}

export function inferSeatCategoryFromTierName(tierName: string, elevation: TierElevation): SeatCategory {
  const lower = tierName.toLowerCase();
  if (lower.includes("wheelchair") || lower.includes("accessible")) return "WHEELCHAIR";
  if (lower.includes("recliner") || lower.includes("lounge")) return "RECLINER";
  if (lower.includes("vip") || lower.includes("royal") || lower.includes("sofa")) return "VIP";
  if (lower.includes("couple")) return "COUPLE";
  if (
    elevation === "upper" ||
    lower.includes("balcony") ||
    lower.includes("premium") ||
    lower.includes("gold") ||
    lower.includes("platinum") ||
    lower.includes("executive") ||
    lower.includes("signature")
  ) {
    return "PREMIUM";
  }
  return "REGULAR";
}

export function parseSeatPattern(
  patternText: string,
  options: {
    screenName?: string;
    screenPosition?: string;
    numberingDirection?: NumberingDirection;
  } = {}
):
  | {
      ok: true;
      layout: MultiTierSeatLayout;
      totalSeats: number;
      rowsCount: number;
      colsCount: number;
    }
  | { ok: false; error: string } {
  const numberingDirection: NumberingDirection = options.numberingDirection ?? "ltr";
  const screenName = options.screenName?.trim() || "Screen 1";
  const screenPosition = options.screenPosition?.trim() || "front";

  const lines = patternText.split(/\r?\n/);
  const tiers: MultiTierSection[] = [];
  let currentTier: MultiTierSection | null = null;
  const seenRowLabels = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i].trim();
    if (!rawLine || rawLine.startsWith("//") || rawLine.startsWith("#")) {
      continue;
    }

    const headerMatch = /^\[([^\]]+)\]$/.exec(rawLine);
    if (headerMatch) {
      if (currentTier && currentTier.rows.length === 0) {
        return { ok: false, error: `Tier "${currentTier.name}" has no rows.` };
      }
      const parts = headerMatch[1].split("|").map((p) => p.trim());
      const tierName = parts[0];
      if (!tierName) {
        return { ok: false, error: `Empty tier name on line ${i + 1}.` };
      }
      let elevation: TierElevation;
      if (parts.length > 1 && parts[1].length > 0) {
        const rawElev = parts[1].toLowerCase();
        if (rawElev !== "upper" && rawElev !== "lower") {
          return {
            ok: false,
            error: `Invalid tier elevation "${parts[1]}" on line ${i + 1}. Use "upper" or "lower".`,
          };
        }
        elevation = rawElev;
      } else {
        elevation = inferElevation(tierName);
      }

      currentTier = { name: tierName, elevation, rows: [] };
      tiers.push(currentTier);
      continue;
    }

    const rowMatch = /^([A-Za-z0-9]{1,6})\s*:\s*(.+)$/.exec(rawLine);
    if (!rowMatch) {
      return {
        ok: false,
        error: `Line ${i + 1} must be a tier header [Name | upper|lower] or a row like "P: XXXXX__XXXXX".`,
      };
    }

    const rowLabel = rowMatch[1].toUpperCase();
    if (seenRowLabels.has(rowLabel)) {
      return { ok: false, error: `Duplicate row label "${rowLabel}" on line ${i + 1}.` };
    }
    seenRowLabels.add(rowLabel);

    const pattern = rowMatch[2].replace(/\s+/g, "");
    if (!pattern) {
      return { ok: false, error: `Row ${rowLabel} has an empty seat pattern.` };
    }

    let seatTotalInRow = 0;
    for (const ch of pattern) {
      if (ch === "X" || ch === "x") {
        seatTotalInRow += 1;
      } else if (ch !== "_") {
        return {
          ok: false,
          error: `Invalid character "${ch}" in row ${rowLabel}. Use X for seats and _ for aisles.`,
        };
      }
    }

    if (seatTotalInRow === 0) {
      return { ok: false, error: `Row ${rowLabel} must contain at least one seat (X).` };
    }

    if (!currentTier) {
      currentTier = { name: "Main Hall", elevation: "lower", rows: [] };
      tiers.push(currentTier);
    }

    const seats: (number | null)[] = [];
    let counter = numberingDirection === "ltr" ? 1 : seatTotalInRow;
    for (const ch of pattern) {
      if (ch === "_") {
        seats.push(null);
      } else {
        seats.push(counter);
        counter += numberingDirection === "ltr" ? 1 : -1;
      }
    }

    currentTier.rows.push({ rowLabel, seats });
  }

  if (currentTier && currentTier.rows.length === 0) {
    return { ok: false, error: `Tier "${currentTier.name}" has no rows.` };
  }
  if (tiers.length === 0) {
    return { ok: false, error: "Pattern must include at least one row of seats." };
  }

  let totalSeats = 0;
  let rowsCount = 0;
  let colsCount = 1;
  for (const tier of tiers) {
    for (const row of tier.rows) {
      rowsCount += 1;
      colsCount = Math.max(colsCount, row.seats.length);
      for (const s of row.seats) {
        if (s !== null) totalSeats += 1;
      }
    }
  }

  if (totalSeats === 0) {
    return { ok: false, error: "Layout must contain at least one seat." };
  }

  return {
    ok: true,
    layout: {
      screenName,
      screenPosition,
      numberingDirection,
      tiers,
    },
    totalSeats,
    rowsCount,
    colsCount,
  };
}

export function flattenMultiTierLayout(layout: MultiTierSeatLayout): {
  rowsCount: number;
  colsCount: number;
  totalSeats: number;
  seats: Array<{
    rowLabel: string;
    seatNumber: string;
    gridRow: number;
    gridCol: number;
    category: SeatCategory;
    basePricePaise: null;
    isAccessible: boolean;
  }>;
} {
  const seats: Array<{
    rowLabel: string;
    seatNumber: string;
    gridRow: number;
    gridCol: number;
    category: SeatCategory;
    basePricePaise: null;
    isAccessible: boolean;
  }> = [];

  let gridRow = 0;
  let colsCount = 1;
  for (const tier of layout.tiers) {
    const category = inferSeatCategoryFromTierName(tier.name, tier.elevation);
    for (const row of tier.rows) {
      colsCount = Math.max(colsCount, row.seats.length);
      for (let gridCol = 0; gridCol < row.seats.length; gridCol += 1) {
        const seatNum = row.seats[gridCol];
        if (seatNum === null) continue;
        seats.push({
          rowLabel: row.rowLabel.toUpperCase(),
          seatNumber: String(seatNum),
          gridRow,
          gridCol,
          category,
          basePricePaise: null,
          isAccessible: category === "WHEELCHAIR",
        });
      }
      gridRow += 1;
    }
  }

  return {
    rowsCount: Math.max(gridRow, 1),
    colsCount,
    totalSeats: seats.length,
    seats,
  };
}

export function formatMultiTierLayoutToPattern(layout: MultiTierSeatLayout): string {
  return layout.tiers
    .map((tier) => {
      const header = `[${tier.name} | ${tier.elevation}]`;
      const rowLines = tier.rows.map(
        (row) => `${row.rowLabel}: ${row.seats.map((s) => (s === null ? "_" : "X")).join("")}`
      );
      return `${header}\n${rowLines.join("\n")}`;
    })
    .join("\n\n");
}
