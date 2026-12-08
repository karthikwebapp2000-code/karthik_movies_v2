import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import { adminApi } from "../../lib/adminApi";

type BrushType = "AISLE" | "REGULAR" | "PREMIUM" | "RECLINER" | "VIP" | "COUPLE" | "WHEELCHAIR";

const BRUSH_COLORS: Record<BrushType, string> = {
  AISLE: "bg-zinc-900 border-zinc-800 text-zinc-600",
  REGULAR: "bg-zinc-700 border-zinc-500 text-white",
  PREMIUM: "bg-amber-600/80 border-amber-400 text-white",
  RECLINER: "bg-purple-600/80 border-purple-400 text-white",
  VIP: "bg-yellow-500/80 border-yellow-300 text-black font-semibold",
  COUPLE: "bg-pink-600/80 border-pink-400 text-white",
  WHEELCHAIR: "bg-sky-600/80 border-sky-400 text-white",
};

function rowToLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

export function SeatLayoutEditor({ user }: { user: User }) {
  const [theatres, setTheatres] = useState<Array<{ id: string; name: string; city_name: string }>>([]);
  const [selectedTheatreId, setSelectedTheatreId] = useState("");
  const [screens, setScreens] = useState<Array<{ id: string; name: string; screen_type: string }>>([]);
  const [screenId, setScreenId] = useState("");
  const [newScreenName, setNewScreenName] = useState("");
  const [rowsCount, setRowsCount] = useState(8);
  const [colsCount, setColsCount] = useState(12);
  const [brush, setBrush] = useState<BrushType>("REGULAR");
  const [grid, setGrid] = useState<Record<string, BrushType>>(() => {
    const initial: Record<string, BrushType> = {};
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 12; c += 1) {
        initial[`${r}:${c}`] = c === 5 || c === 6 ? "AISLE" : r >= 6 ? "PREMIUM" : "REGULAR";
      }
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/v1/theatres?limit=50")
      .then((r) => r.json())
      .then((d: { theatres?: typeof theatres }) => {
        const list = d.theatres ?? [];
        setTheatres(list);
        if (list.length > 0) setSelectedTheatreId(list[0].id);
      })
      .catch(() => setTheatres([]));
  }, []);

  useEffect(() => {
    if (!selectedTheatreId) return;
    fetch(`/api/v1/theatres/${encodeURIComponent(selectedTheatreId)}/screens`)
      .then((r) => r.json())
      .then((d: { screens?: typeof screens }) => {
        const list = d.screens ?? [];
        setScreens(list);
        setScreenId(list[0]?.id ?? "");
      })
      .catch(() => setScreens([]));
  }, [selectedTheatreId]);

  const activeSeatCount = useMemo(() => {
    let count = 0;
    for (let r = 0; r < rowsCount; r += 1) {
      for (let c = 0; c < colsCount; c += 1) {
        if ((grid[`${r}:${c}`] ?? "REGULAR") !== "AISLE") count += 1;
      }
    }
    return count;
  }, [grid, rowsCount, colsCount]);

  function toggleCell(r: number, c: number) {
    setGrid((prev) => ({ ...prev, [`${r}:${c}`]: brush }));
  }

  async function handleCreateScreen() {
    if (!selectedTheatreId || !newScreenName.trim()) return;
    const res = await adminApi.createScreen(user, selectedTheatreId, {
      name: newScreenName.trim(),
      screenType: "2D",
      orientation: "FRONT_SCREEN",
    });
    const created = { id: res.screenId, name: newScreenName.trim(), screen_type: "2D" };
    setScreens((prev) => [...prev, created]);
    setScreenId(res.screenId);
    setNewScreenName("");
    setMessage(`Created screen "${created.name}". Now customize & save its seat layout.`);
  }

  async function handleSave() {
    if (!screenId.trim()) {
      setMessage("Select or create a Screen first.");
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const seats: Array<{
        rowLabel: string;
        seatNumber: string;
        gridRow: number;
        gridCol: number;
        category: Exclude<BrushType, "AISLE">;
      }> = [];

      for (let r = 0; r < rowsCount; r += 1) {
        let seatNum = 1;
        const rowLabel = rowToLetter(r);
        for (let c = 0; c < colsCount; c += 1) {
          const cell = grid[`${r}:${c}`] ?? "REGULAR";
          if (cell === "AISLE") continue;
          seats.push({ rowLabel, seatNumber: String(seatNum), gridRow: r, gridCol: c, category: cell });
          seatNum += 1;
        }
      }

      const res = await adminApi.saveSeatLayout(user, screenId.trim(), {
        rowsCount,
        colsCount,
        publishImmediately: true,
        seats,
      });
      setMessage(`Published layout v${res.versionNumber} (${res.totalSeats} seats).`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to save layout.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col text-xs text-zinc-400">
          Verified Theatre
          <select
            value={selectedTheatreId}
            onChange={(e) => setSelectedTheatreId(e.target.value)}
            className="mt-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
          >
            {theatres.length === 0 ? (
              <option value="">No verified theatres yet</option>
            ) : (
              theatres.map((t) => (
                <option key={t.id} value={t.id}>{t.name} ({t.city_name})</option>
              ))
            )}
          </select>
        </label>

        <label className="flex flex-col text-xs text-zinc-400">
          Screen
          <select
            value={screenId}
            onChange={(e) => setScreenId(e.target.value)}
            className="mt-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
          >
            {screens.length === 0 ? (
              <option value="">No screens yet — create one below</option>
            ) : (
              screens.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.screen_type})</option>
              ))
            )}
          </select>
        </label>
      </div>

      {selectedTheatreId && (
        <div className="flex flex-wrap gap-2">
          <input
            value={newScreenName}
            onChange={(e) => setNewScreenName(e.target.value)}
            placeholder="New screen name (e.g. Screen 1)"
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-white"
          />
          <button
            type="button"
            onClick={handleCreateScreen}
            className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-white"
          >
            + Add Screen
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-xs text-zinc-400">
          Rows
          <input
            type="number"
            min={1}
            max={26}
            value={rowsCount}
            onChange={(e) => setRowsCount(Math.min(26, Math.max(1, Number(e.target.value) || 1)))}
            className="mt-1 w-20 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
          />
        </label>
        <label className="flex flex-col text-xs text-zinc-400">
          Cols
          <input
            type="number"
            min={1}
            max={30}
            value={colsCount}
            onChange={(e) => setColsCount(Math.min(30, Math.max(1, Number(e.target.value) || 1)))}
            className="mt-1 w-20 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
          />
        </label>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
        >
          {saving ? "Saving..." : `Publish Layout (${activeSeatCount} seats)`}
        </button>
        {screenId && (
          <a
            href={`/seats/3d?screenId=${encodeURIComponent(screenId)}`}
            className="rounded-lg border border-amber-500/50 px-3 py-2 text-xs font-semibold text-amber-300"
          >
            View 3D Output →
          </a>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(BRUSH_COLORS) as BrushType[]).map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setBrush(type)}
            className={`rounded-md border px-2.5 py-1 text-xs ${BRUSH_COLORS[type]} ${
              brush === type ? "ring-2 ring-amber-400" : "opacity-80"
            }`}
          >
            {type}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="mb-3 text-center text-xs tracking-widest text-zinc-500">
          ──────── SCREEN THIS WAY ────────
        </div>
        <div className="inline-flex flex-col gap-1.5">
          {Array.from({ length: rowsCount }, (_, r) => (
            <div key={r} className="flex items-center gap-1.5">
              <span className="w-5 text-xs text-zinc-400">{rowToLetter(r)}</span>
              {Array.from({ length: colsCount }, (_, c) => {
                const cell = grid[`${r}:${c}`] ?? "REGULAR";
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleCell(r, c)}
                    className={`h-7 w-7 rounded border text-[10px] ${BRUSH_COLORS[cell]}`}
                    title={`${rowToLetter(r)} col ${c + 1}: ${cell}`}
                  >
                    {cell === "AISLE" ? "" : cell[0]}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {message && <p className="text-sm text-amber-400">{message}</p>}
    </div>
  );
}
