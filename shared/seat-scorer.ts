export interface SeatScoreInput {
  seat_code: string;
  grid_row: number;
  grid_col: number;
  category?: string;
}

export interface SeatScoreResult {
  seatCode: string;
  score: number;
  isBestSeat: boolean;
  isTopPick: boolean;
}

/**
 * Computes a 0-100 viewing-comfort score for each seat using:
 * - 42% Horizontal FOV (ideal ~36° viewing angle at ~65% depth)
 * - 38% Yaw (horizontal center alignment)
 * - 20% Pitch (vertical eye-level comfort)
 * Marks 85+ sweet-spot seats as Best Seat and #1 as topPick.
 */
export function scoreSeats(
  seats: SeatScoreInput[],
  rowsCount: number,
  colsCount: number
): Map<string, SeatScoreResult> {
  const result = new Map<string, SeatScoreResult>();
  if (seats.length === 0) return result;

  const centerCol = Math.max(0, (colsCount - 1) / 2);
  const idealRow = Math.max(0, (rowsCount - 1) * 0.65);

  const scored: Array<{ seatCode: string; score: number }> = [];

  for (const seat of seats) {
    // 1. Horizontal FOV (42%): peaks around 65% depth from screen
    const rowRatio = rowsCount <= 1 ? 0.65 : seat.grid_row / (rowsCount - 1);
    const fovScore = Math.max(0, 1 - Math.abs(rowRatio - 0.65) * 1.5);

    // 2. Yaw (38%): horizontal center alignment
    const yawDist = centerCol === 0 ? 0 : Math.abs(seat.grid_col - centerCol) / centerCol;
    const yawScore = Math.max(0, 1 - yawDist);

    // 3. Pitch (20%): vertical comfort (front rows have steep upward neck tilt)
    const pitchDist = rowsCount <= 1 ? 0 : Math.abs(seat.grid_row - idealRow) / rowsCount;
    const pitchScore = Math.max(0, 1 - pitchDist * 1.35);

    const score = Math.min(
      100,
      Math.round((fovScore * 0.42 + yawScore * 0.38 + pitchScore * 0.2) * 100)
    );
    scored.push({ seatCode: seat.seat_code, score });
  }

  const sorted = [...scored].sort((a, b) => b.score - a.score);
  const topCode = sorted[0]?.seatCode;

  for (const item of scored) {
    result.set(item.seatCode, {
      seatCode: item.seatCode,
      score: item.score,
      isBestSeat: item.score >= 85,
      isTopPick: item.seatCode === topCode,
    });
  }

  return result;
}

/**
 * Finds 1-6 contiguous seats in the same row without crossing aisle gaps (missing grid_col).
 */
export function findBestContiguousSeats(
  seats: SeatScoreInput[],
  count: number,
  rowsCount: number,
  colsCount: number
): string[] {
  const targetCount = Math.min(6, Math.max(1, Math.floor(count)));
  const scores = scoreSeats(seats, rowsCount, colsCount);

  const byRow = new Map<number, SeatScoreInput[]>();
  for (const s of seats) {
    const list = byRow.get(s.grid_row) ?? [];
    list.push(s);
    byRow.set(s.grid_row, list);
  }

  let bestGroup: string[] = [];
  let bestAvg = -1;

  for (const rowSeats of byRow.values()) {
    const sorted = [...rowSeats].sort((a, b) => a.grid_col - b.grid_col);
    for (let i = 0; i <= sorted.length - targetCount; i += 1) {
      const slice = sorted.slice(i, i + targetCount);
      let contiguous = true;
      for (let j = 1; j < slice.length; j += 1) {
        if (slice[j].grid_col !== slice[j - 1].grid_col + 1) {
          contiguous = false;
          break;
        }
      }
      if (!contiguous) continue;
      const avg =
        slice.reduce((sum, s) => sum + (scores.get(s.seat_code)?.score ?? 0), 0) / targetCount;
      if (avg > bestAvg) {
        bestAvg = avg;
        bestGroup = slice.map((s) => s.seat_code);
      }
    }
  }

  return bestGroup;
}
