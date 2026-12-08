import { z } from "zod";
import type { ExternalTheatreRecord } from "./openstreetmap.ts";

const jsonTheatreItemSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1),
  address: z.string().trim().min(1),
  area: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  operator: z.string().trim().optional(),
  screens: z.number().int().min(1).default(1),
});

export const jsonTheatreBatchSchema = z.array(jsonTheatreItemSchema).min(1).max(500);

export function parseTheatreJson(payload: unknown): ExternalTheatreRecord[] {
  const items = jsonTheatreBatchSchema.parse(payload);
  return items.map((item, idx) => ({
    sourceRecordId: item.id ?? `json-item-${idx + 1}`,
    name: item.name,
    address: item.address,
    area: item.area,
    cityName: item.city,
    stateName: item.state,
    latitude: item.latitude,
    longitude: item.longitude,
    operatorName: item.operator,
    screenCount: item.screens,
    tags: { name: item.name, screens: String(item.screens), operator: item.operator },
    rawPayload: item,
  }));
}
