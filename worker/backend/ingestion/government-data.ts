import type { ExternalTheatreRecord } from "./openstreetmap.ts";

export interface GovernmentOpenDataAdapter {
  readonly sourceId: string;
  readonly license: string;
  fetchRecords(stateCode: string): Promise<ExternalTheatreRecord[]>;
}

/**
 * Replaceable adapter for permitted Indian government / municipal open-data portals
 * (e.g., state film development corporations or open-data registries where reuse is allowed).
 */
export class UnconfiguredGovernmentDataAdapter implements GovernmentOpenDataAdapter {
  readonly sourceId = "government_open_data";
  readonly license = "GODL-India";

  async fetchRecords(): Promise<ExternalTheatreRecord[]> {
    return [];
  }
}
