import { scoreSeats } from "../../../shared/seat-scorer";

export interface SeatItem {
  id: string;
  row_label: string;
  seat_number: string;
  seat_code: string;
  grid_row: number;
  grid_col: number;
  category: "REGULAR" | "PREMIUM" | "RECLINER" | "VIP" | "COUPLE" | "WHEELCHAIR";
  base_price_paise: number | null;
  is_accessible: 0 | 1;
  state?: "AVAILABLE" | "SELECTED" | "TEMPORARILY_LOCKED" | "BOOKED" | "UNAVAILABLE";
}

const CATEGORY_STYLE: Record<SeatItem["category"], string> = {
  REGULAR: "border-zinc-600 bg-zinc-800 text-zinc-200",
  PREMIUM: "border-amber-500/70 bg-amber-950/60 text-amber-200",
  RECLINER: "border-purple-500/70 bg-purple-950/60 text-purple-200",
  VIP: "border-yellow-400 bg-yellow-900/50 text-yellow-200",
  COUPLE: "border-pink-500/70 bg-pink-950/60 text-pink-200",
  WHEELCHAIR: "border-sky-400 bg-sky-950/60 text-sky-200",
};

export function SeatGrid2D({
  rowsCount,
  colsCount,
  seats,
  selectedCodes,
  onToggleSeat,
}: {
  rowsCount: number;
  colsCount: number;
  seats: SeatItem[];
  selectedCodes: string[];
  onToggleSeat: (seat: SeatItem) => void;
}) {
  const byCoord = new Map<string, SeatItem>();
  for (const s of seats) {
    byCoord.set(`${s.grid_row}:${s.grid_col}`, s);
  }
  const scores = scoreSeats(seats, rowsCount, colsCount);

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
        Live seat availability & booking confirmation require an authorized cinema provider (Stage 11–12). Selections below are layout previews only.
      </div>

      <div className="mx-auto max-w-md rounded-t-full border-t-4 border-amber-400/80 pt-2 text-center text-xs font-semibold tracking-widest text-zinc-400">
        SCREEN
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="mx-auto inline-flex flex-col gap-1.5">
          {Array.from({ length: rowsCount }, (_, r) => {
            const firstInRow = seats.find((s) => s.grid_row === r);
            return (
              <div key={r} className="flex items-center gap-1.5">
                <span className="w-6 text-xs font-medium text-zinc-500">
                  {firstInRow?.row_label ?? ""}
                </span>
                {Array.from({ length: colsCount }, (_, c) => {
                  const seat = byCoord.get(`${r}:${c}`);
                  if (!seat) {
                    return <div key={c} className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden="true" />;
                  }
                  const isSelected = selectedCodes.includes(seat.seat_code);
                  const seatScore = scores.get(seat.seat_code);
                  const isBest = Boolean(seatScore?.isBestSeat);
                  const isDisabled =
                    seat.state === "BOOKED" ||
                    seat.state === "TEMPORARILY_LOCKED" ||
                    seat.state === "UNAVAILABLE";

                  return (
                    <button
                      key={seat.id}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => onToggleSeat(seat)}
                      title={`Seat ${seat.seat_code} · Score ${seatScore?.score ?? 0}/100${isBest ? " · ★ Best Seat" : ""}`}
                      aria-label={`Seat ${seat.seat_code} (${seat.category}), Score ${seatScore?.score ?? 0} out of 100${isBest ? ", Best Seat" : ""}`}
                      className={`h-7 w-7 rounded border text-[10px] font-medium transition sm:h-8 sm:w-8 ${
                        isDisabled
                          ? "cursor-not-allowed border-zinc-800 bg-zinc-900 text-zinc-600"
                          : isSelected
                          ? "scale-105 border-amber-300 bg-amber-400 font-bold text-black shadow-md shadow-amber-500/30"
                          : isBest
                          ? `${CATEGORY_STYLE[seat.category]} ring-2 ring-yellow-400/80`
                          : CATEGORY_STYLE[seat.category]
                      }`}
                    >
                      {seat.seat_number}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 text-xs text-zinc-400">
        <span className="flex items-center gap-1.5 text-yellow-300">
          <span className="inline-block h-3 w-3 rounded border border-yellow-400 bg-zinc-800 ring-2 ring-yellow-400/80" />
          Best Seat (Top 15%)
        </span>
        {(["REGULAR", "PREMIUM", "RECLINER", "VIP", "COUPLE", "WHEELCHAIR"] as const).map((cat) => (
          <span key={cat} className="flex items-center gap-1.5">
            <span className={`inline-block h-3 w-3 rounded border ${CATEGORY_STYLE[cat]}`} />
            {cat}
          </span>
        ))}
      </div>
    </div>
  );
}
