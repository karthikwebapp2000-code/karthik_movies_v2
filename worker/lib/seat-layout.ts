import { z } from "zod";
import {
  flattenMultiTierLayout,
  multiTierSeatLayoutSchema,
  SEAT_CATEGORIES,
  type MultiTierSeatLayout,
  type SeatCategory,
} from "../../shared/seat-layout-pattern.ts";

export { SEAT_CATEGORIES, type SeatCategory };

export const seatCellInputSchema = z.object({
  rowLabel: z.string().trim().min(1).max(6),
  seatNumber: z.string().trim().min(1).max(6),
  gridRow: z.number().int().min(0).max(50),
  gridCol: z.number().int().min(0).max(60),
  category: z.enum(SEAT_CATEGORIES),
  basePricePaise: z.number().int().min(0).nullable().optional(),
  isAccessible: z.boolean().optional(),
});

export const createSeatLayoutSchema = z.object({
  rowsCount: z.number().int().min(1).max(45),
  colsCount: z.number().int().min(1).max(60),
  publishImmediately: z.boolean().default(true),
  seats: z.array(seatCellInputSchema).min(1).max(2000),
  multiTierLayout: multiTierSeatLayoutSchema.optional(),
});

export type CreateSeatLayoutInput = z.infer<typeof createSeatLayoutSchema>;

export interface NormalizedSeatRecord {
  id: string;
  rowLabel: string;
  seatNumber: string;
  seatCode: string;
  gridRow: number;
  gridCol: number;
  category: SeatCategory;
  basePricePaise: number | null;
  isAccessible: 0 | 1;
}

export function resolveSeatLayoutPayload(
  body: unknown,
  fallbackScreenName = "Screen 1"
):
  | {
      ok: true;
      data: CreateSeatLayoutInput;
      multiTierLayout: MultiTierSeatLayout;
    }
  | { ok: false; error: string } {
  // Check if direct multi-tier payload `{ screenName, screenPosition, numberingDirection, tiers, publishImmediately }`
  if (body && typeof body === "object" && "tiers" in body && !("seats" in body)) {
    const publishImmediately =
      "publishImmediately" in body && typeof (body as { publishImmediately?: unknown }).publishImmediately === "boolean"
        ? (body as { publishImmediately: boolean }).publishImmediately
        : true;
    const parsedMulti = multiTierSeatLayoutSchema.safeParse(body);
    if (!parsedMulti.success) {
      return { ok: false, error: "Invalid multi-tier seat layout payload." };
    }
    const flattened = flattenMultiTierLayout(parsedMulti.data);
    if (flattened.totalSeats === 0) {
      return { ok: false, error: "Multi-tier layout must contain at least one seat." };
    }
    return {
      ok: true,
      data: {
        rowsCount: flattened.rowsCount,
        colsCount: flattened.colsCount,
        publishImmediately,
        seats: flattened.seats,
        multiTierLayout: parsedMulti.data,
      },
      multiTierLayout: parsedMulti.data,
    };
  }

  const parsed = createSeatLayoutSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: "Invalid seat layout payload." };
  }

  if (parsed.data.multiTierLayout) {
    return {
      ok: true,
      data: parsed.data,
      multiTierLayout: parsed.data.multiTierLayout,
    };
  }

  // Synthesize static multi-tier JSON from flat grid seats for consistent cloning & storage
  const rowsMap = new Map<number, { rowLabel: string; cols: Map<number, number> }>();
  for (const s of parsed.data.seats) {
    let rowEntry = rowsMap.get(s.gridRow);
    if (!rowEntry) {
      rowEntry = { rowLabel: s.rowLabel.toUpperCase(), cols: new Map() };
      rowsMap.set(s.gridRow, rowEntry);
    }
    const num = Number.parseInt(s.seatNumber, 10);
    rowEntry.cols.set(s.gridCol, Number.isFinite(num) && num > 0 ? num : rowEntry.cols.size + 1);
  }

  const sortedRows = Array.from(rowsMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, row]) => {
      const seatsArr: (number | null)[] = [];
      for (let c = 0; c < parsed.data.colsCount; c += 1) {
        seatsArr.push(row.cols.get(c) ?? null);
      }
      return { rowLabel: row.rowLabel, seats: seatsArr };
    });

  return {
    ok: true,
    data: parsed.data,
    multiTierLayout: {
      screenName: fallbackScreenName,
      screenPosition: "front",
      numberingDirection: "ltr",
      tiers: [
        {
          name: "Main Hall",
          elevation: "lower",
          rows: sortedRows.length > 0 ? sortedRows : [{ rowLabel: "A", seats: [1] }],
        },
      ],
    },
  };
}

export function normalizeAndValidateSeats(
  input: CreateSeatLayoutInput
): { ok: true; seats: NormalizedSeatRecord[] } | { ok: false; error: string } {
  const seenCodes = new Set<string>();
  const seenCoords = new Set<string>();
  const normalized: NormalizedSeatRecord[] = [];

  for (const cell of input.seats) {
    if (cell.gridRow >= input.rowsCount || cell.gridCol >= input.colsCount) {
      return {
        ok: false,
        error: `Seat ${cell.rowLabel}${cell.seatNumber} exceeds grid bounds (${input.rowsCount}x${input.colsCount}).`,
      };
    }

    const seatCode = `${cell.rowLabel.toUpperCase()}${cell.seatNumber.toUpperCase()}`;
    if (seenCodes.has(seatCode)) {
      return { ok: false, error: `Duplicate seat code detected: ${seatCode}` };
    }
    seenCodes.add(seatCode);

    const coordKey = `${cell.gridRow}:${cell.gridCol}`;
    if (seenCoords.has(coordKey)) {
      return { ok: false, error: `Duplicate grid coordinate detected at row ${cell.gridRow}, col ${cell.gridCol}.` };
    }
    seenCoords.add(coordKey);

    const isAccessible = cell.category === "WHEELCHAIR" || Boolean(cell.isAccessible) ? 1 : 0;

    normalized.push({
      id: crypto.randomUUID(),
      rowLabel: cell.rowLabel.toUpperCase(),
      seatNumber: cell.seatNumber.toUpperCase(),
      seatCode,
      gridRow: cell.gridRow,
      gridCol: cell.gridCol,
      category: cell.category,
      basePricePaise: cell.basePricePaise ?? null,
      isAccessible,
    });
  }

  return { ok: true, seats: normalized };
}
