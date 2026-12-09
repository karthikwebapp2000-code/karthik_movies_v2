import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import {
  bulkImportScreensSchema,
  formatMultiTierLayoutToPattern,
  INDIAN_CINEMA_PRESETS,
  multiTierSeatLayoutSchema,
  parseSeatPattern,
  type NumberingDirection,
} from "../../../shared/seat-layout-pattern";
import { adminApi, type AdminScreenRow, type AdminTheatreRow } from "../../lib/adminApi";

type BrushType = "AISLE" | "REGULAR" | "PREMIUM" | "RECLINER" | "VIP" | "COUPLE" | "WHEELCHAIR";
type EditorMode = "pattern" | "grid" | "bulk";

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

export function SeatLayoutEditor({
  user,
  initialTheatreId,
}: {
  user: User;
  initialTheatreId?: string | null;
}) {
  const [theatreFilter, setTheatreFilter] = useState<"most_requested" | "all">("most_requested");
  const [theatres, setTheatres] = useState<AdminTheatreRow[]>([]);
  const [selectedTheatreId, setSelectedTheatreId] = useState(initialTheatreId ?? "");
  const [screens, setScreens] = useState<AdminScreenRow[]>([]);
  const [screenId, setScreenId] = useState("");
  const [newScreenName, setNewScreenName] = useState("");
  const [mode, setMode] = useState<EditorMode>("pattern");

  // Pattern Builder state
  const [patternScreenName, setPatternScreenName] = useState("Screen 1");
  const [screenPosition, setScreenPosition] = useState("front");
  const [numberingDirection, setNumberingDirection] = useState<NumberingDirection>("ltr");
  const [patternText, setPatternText] = useState(INDIAN_CINEMA_PRESETS[0].pattern);

  // Bulk JSON state
  const [bulkJsonText, setBulkJsonText] = useState("");

  // Visual Grid state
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
  const [cloning, setCloning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (initialTheatreId) {
      setSelectedTheatreId(initialTheatreId);
    }
  }, [initialTheatreId]);

  useEffect(() => {
    let cancelled = false;
    adminApi
      .getTheatres(
        user,
        theatreFilter === "most_requested"
          ? { filter: "unmapped", sort: "most_requested", limit: 100 }
          : { filter: "all", sort: "name", limit: 100 }
      )
      .then((d) => {
        if (cancelled) return;
        const list = d.theatres ?? [];
        setTheatres(list);
        if (initialTheatreId && list.some((t) => t.id === initialTheatreId)) {
          setSelectedTheatreId(initialTheatreId);
        } else if (!selectedTheatreId && list.length > 0) {
          setSelectedTheatreId(list[0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setTheatres([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user, theatreFilter, initialTheatreId]);

  useEffect(() => {
    if (!selectedTheatreId) {
      setScreens([]);
      setScreenId("");
      return;
    }
    let cancelled = false;
    adminApi
      .getTheatreScreens(user, selectedTheatreId)
      .then((d) => {
        if (cancelled) return;
        const list = d.screens ?? [];
        setScreens(list);
        setScreenId((prev) => (list.some((s) => s.id === prev) ? prev : list[0]?.id ?? ""));
      })
      .catch(() => {
        if (!cancelled) setScreens([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user, selectedTheatreId]);

  // Sync pattern editor when selecting an existing screen that already stores multi-tier layout JSON
  useEffect(() => {
    const active = screens.find((s) => s.id === screenId);
    if (!active) return;
    setPatternScreenName(active.name);
    if (active.screen_position) setScreenPosition(active.screen_position);
    if (active.numbering_direction === "rtl" || active.numbering_direction === "ltr") {
      setNumberingDirection(active.numbering_direction);
    }
    if (active.layout_json) {
      try {
        const parsed = multiTierSeatLayoutSchema.safeParse(JSON.parse(active.layout_json));
        if (parsed.success) {
          setPatternText(formatMultiTierLayoutToPattern(parsed.data));
          setScreenPosition(parsed.data.screenPosition);
          setNumberingDirection(parsed.data.numberingDirection);
        }
      } catch {
        // Keep current editor pattern if stored JSON cannot be parsed
      }
    }
  }, [screenId, screens]);

  const parsedPattern = useMemo(
    () =>
      parseSeatPattern(patternText, {
        screenName: patternScreenName,
        screenPosition,
        numberingDirection,
      }),
    [patternText, patternScreenName, screenPosition, numberingDirection]
  );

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

  function applyPreset(presetId: string) {
    const preset = INDIAN_CINEMA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setPatternText(preset.pattern);
    setScreenPosition(preset.screenPosition);
    setNumberingDirection(preset.numberingDirection);
    if (!screenId) setPatternScreenName(preset.screenName);
    setMessage(`Loaded preset "${preset.label}".`);
  }

  async function handleCreateScreen() {
    if (!selectedTheatreId || !newScreenName.trim()) return;
    setMessage(null);
    try {
      const res = await adminApi.createScreen(user, selectedTheatreId, {
        name: newScreenName.trim(),
        screenType: "2D",
        orientation: "FRONT_SCREEN",
        screenPosition,
        numberingDirection,
      });
      const created: AdminScreenRow = {
        id: res.screenId,
        theatre_id: selectedTheatreId,
        name: newScreenName.trim(),
        screen_type: "2D",
        orientation: "FRONT_SCREEN",
        screen_position: screenPosition,
        numbering_direction: numberingDirection,
        total_seats: 0,
      };
      setScreens((prev) => [...prev, created]);
      setScreenId(res.screenId);
      setPatternScreenName(created.name);
      setNewScreenName("");
      setMessage(`Created screen "${created.name}". Now customize & save its seat layout.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to create screen.");
    }
  }

  async function handleCloneScreen() {
    if (!screenId) {
      setMessage("Select an existing screen to clone.");
      return;
    }
    setCloning(true);
    setMessage(null);
    try {
      const res = await adminApi.cloneScreen(user, screenId);
      setScreens((prev) => [...prev, res.screen]);
      setScreenId(res.screen.id);
      setMessage(`Cloned to "${res.screen.name}" (${res.screen.total_seats} seats).`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to clone screen.");
    } finally {
      setCloning(false);
    }
  }

  async function handleSavePattern() {
    if (!screenId.trim()) {
      setMessage("Select or create a Screen first.");
      return;
    }
    if (!parsedPattern.ok) {
      setMessage(parsedPattern.error);
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const res = await adminApi.saveSeatLayout(user, screenId.trim(), {
        ...parsedPattern.layout,
        publishImmediately: true,
      });
      setScreens((prev) =>
        prev.map((s) =>
          s.id === screenId
            ? {
                ...s,
                total_seats: res.totalSeats,
                layout_json: JSON.stringify(parsedPattern.layout),
              }
            : s
        )
      );
      setTheatres((prev) =>
        prev.map((t) => (t.id === selectedTheatreId ? { ...t, has_seat_map: 1 } : t))
      );
      setMessage(`Published multi-tier layout v${res.versionNumber} (${res.totalSeats} seats).`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to save multi-tier layout.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveGrid() {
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

  async function handleBulkImport() {
    setSaving(true);
    setMessage(null);
    try {
      const raw = JSON.parse(bulkJsonText) as unknown;
      const parsedBulk = bulkImportScreensSchema.safeParse(raw);
      if (!parsedBulk.success) {
        setMessage("Invalid bulk JSON: expected { theatreId?, screens: [MultiTierSeatLayout...] }.");
        setSaving(false);
        return;
      }
      const targetTheatreId = parsedBulk.data.theatreId?.trim() || selectedTheatreId;
      if (!targetTheatreId) {
        setMessage("Provide theatreId in JSON or select a theatre above.");
        setSaving(false);
        return;
      }

      const res = await adminApi.bulkImportScreens(user, {
        theatreId: targetTheatreId,
        screens: parsedBulk.data.screens,
      });
      if (targetTheatreId === selectedTheatreId) {
        const refreshed = await adminApi.getTheatreScreens(user, targetTheatreId);
        setScreens(refreshed.screens);
        if (refreshed.screens.length > 0 && !screenId) {
          setScreenId(refreshed.screens[0].id);
        }
      }
      setMessage(
        `Bulk imported ${res.screensImported} screen(s) (${res.totalSeats} total seats) in one D1 transaction.`
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Invalid bulk import JSON.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-zinc-400">Theatre Filter:</span>
          <select
            value={theatreFilter}
            onChange={(e) => setTheatreFilter(e.target.value as "most_requested" | "all")}
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
          >
            <option value="most_requested">Most Requested (Unmapped)</option>
            <option value="all">All Theatres (A–Z)</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["pattern", "Pattern Builder"],
              ["grid", "Visual Grid"],
              ["bulk", "Bulk Import JSON"],
            ] as Array<[EditorMode, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                mode === id ? "bg-amber-500 text-black" : "bg-zinc-900 text-zinc-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col text-xs text-zinc-400">
          Theatre ({theatres.length})
          <select
            value={selectedTheatreId}
            onChange={(e) => setSelectedTheatreId(e.target.value)}
            className="mt-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
          >
            {theatres.length === 0 ? (
              <option value="">No theatres matched</option>
            ) : (
              theatres.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.city_name || t.city || t.state_id})
                  {t.has_seat_map === 0 ? ` · ${t.request_count} req` : " · Mapped"}
                </option>
              ))
            )}
          </select>
        </label>

        <label className="flex flex-col text-xs text-zinc-400">
          Screen
          <div className="mt-1 flex gap-2">
            <select
              value={screenId}
              onChange={(e) => setScreenId(e.target.value)}
              className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
            >
              {screens.length === 0 ? (
                <option value="">No screens yet — create one below</option>
              ) : (
                screens.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.screen_type} · {s.total_seats} seats)
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={!screenId || cloning}
              onClick={handleCloneScreen}
              className="rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 disabled:opacity-40"
            >
              {cloning ? "Cloning..." : "Clone Screen"}
            </button>
          </div>
        </label>
      </div>

      {selectedTheatreId && (
        <div className="flex flex-wrap items-center gap-2">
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
          {screenId && (
            <a
              href={`/seats/3d?screenId=${encodeURIComponent(screenId)}`}
              className="rounded-lg border border-amber-500/50 px-3 py-1.5 text-xs font-semibold text-amber-300"
            >
              View 3D Output →
            </a>
          )}
        </div>
      )}

      {mode === "pattern" && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-zinc-400">One-Click Indian Cinema Presets</div>
              <label className="cursor-pointer rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
                Upload Seat Screenshot (AI)
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = async () => {
                      const dataUrl = String(reader.result ?? "");
                      const base64 = dataUrl.split(",")[1] ?? "";
                      if (!base64) return;
                      setMessage("Parsing seat map screenshot...");
                      try {
                        const res = await adminApi.parseSeatScreenshot(user, {
                          imageBase64: base64,
                          mimeType: file.type || "image/png",
                          screenName: patternScreenName,
                        });
                        setPatternText(res.pattern);
                        setMessage(res.message ?? `Parsed screenshot via ${res.source}.`);
                      } catch (err) {
                        setMessage(err instanceof Error ? err.message : "Screenshot parse failed.");
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {INDIAN_CINEMA_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-amber-400 hover:text-amber-300"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col text-xs text-zinc-400">
              Screen Name
              <input
                value={patternScreenName}
                onChange={(e) => setPatternScreenName(e.target.value)}
                className="mt-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="flex flex-col text-xs text-zinc-400">
              Screen Position
              <select
                value={screenPosition}
                onChange={(e) => setScreenPosition(e.target.value)}
                className="mt-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
              >
                <option value="front">Front</option>
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
              </select>
            </label>
            <label className="flex flex-col text-xs text-zinc-400">
              Seat Numbering Direction
              <div className="mt-1 flex gap-2">
                <button
                  type="button"
                  onClick={() => setNumberingDirection("ltr")}
                  className={`flex-1 rounded-lg border px-2 py-2 text-xs font-semibold ${
                    numberingDirection === "ltr"
                      ? "border-amber-400 bg-amber-500/20 text-amber-300"
                      : "border-zinc-700 bg-zinc-900 text-zinc-300"
                  }`}
                >
                  Left → Right
                </button>
                <button
                  type="button"
                  onClick={() => setNumberingDirection("rtl")}
                  className={`flex-1 rounded-lg border px-2 py-2 text-xs font-semibold ${
                    numberingDirection === "rtl"
                      ? "border-amber-400 bg-amber-500/20 text-amber-300"
                      : "border-zinc-700 bg-zinc-900 text-zinc-300"
                  }`}
                >
                  Right → Left
                </button>
              </div>
            </label>
          </div>

          <label className="block text-xs text-zinc-400">
            Multi-Tier Text Pattern (<code className="text-amber-300">[Tier | upper|lower]</code>,{" "}
            <code className="text-amber-300">P: XXXXX__XXXXX</code> where <code className="text-amber-300">X</code> =
            seat, <code className="text-amber-300">_</code> = aisle)
            <textarea
              rows={12}
              value={patternText}
              onChange={(e) => setPatternText(e.target.value)}
              spellCheck={false}
              className="mt-1 w-full rounded-xl border border-zinc-700 bg-zinc-900 p-3 font-mono text-xs text-white"
            />
          </label>

          {!parsedPattern.ok ? (
            <div className="rounded-lg border border-rose-800 bg-rose-950/50 p-3 text-xs text-rose-200">
              {parsedPattern.error}
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-zinc-300">
                  Preview: <strong>{parsedPattern.layout.tiers.length}</strong> tier(s) ·{" "}
                  <strong>{parsedPattern.rowsCount}</strong> row(s) ·{" "}
                  <strong>{parsedPattern.totalSeats}</strong> seats ({numberingDirection.toUpperCase()})
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSavePattern}
                  className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black disabled:opacity-50"
                >
                  {saving ? "Publishing..." : `Publish Multi-Tier Layout (${parsedPattern.totalSeats} seats)`}
                </button>
              </div>

              <div className="overflow-x-auto space-y-3 pb-1">
                {parsedPattern.layout.tiers.map((tier) => (
                  <div key={tier.name} className="space-y-1.5 rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-white">{tier.name}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
                          tier.elevation === "upper"
                            ? "bg-purple-500/20 text-purple-300"
                            : "bg-zinc-800 text-zinc-300"
                        }`}
                      >
                        {tier.elevation}
                      </span>
                    </div>
                    <div className="inline-flex flex-col gap-1">
                      {tier.rows.map((row) => (
                        <div key={row.rowLabel} className="flex items-center gap-1">
                          <span className="w-6 text-[10px] font-semibold text-zinc-400">{row.rowLabel}</span>
                          {row.seats.map((seatNum, idx) =>
                            seatNum === null ? (
                              <span key={idx} className="inline-block h-5 w-4" aria-hidden="true" />
                            ) : (
                              <span
                                key={idx}
                                className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-zinc-600 bg-zinc-800 px-1 text-[10px] text-zinc-100"
                              >
                                {seatNum}
                              </span>
                            )
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="text-center text-[10px] tracking-widest text-zinc-500">
                  ──────── SCREEN ({screenPosition.toUpperCase()}) ────────
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {mode === "grid" && (
        <div className="space-y-4">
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
              onClick={handleSaveGrid}
              className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
            >
              {saving ? "Saving..." : `Publish Layout (${activeSeatCount} seats)`}
            </button>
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
        </div>
      )}

      {mode === "bulk" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-zinc-400">
              Paste <code className="text-amber-300">{`{ "theatreId": "...", "screens": [...] }`}</code> to save
              multiple screens in a single D1 transaction.
            </span>
            <button
              type="button"
              onClick={() => {
                if (!parsedPattern.ok) return;
                setBulkJsonText(
                  JSON.stringify(
                    {
                      theatreId: selectedTheatreId || "theatre-id",
                      screens: [
                        parsedPattern.layout,
                        { ...parsedPattern.layout, screenName: "Screen 2" },
                      ],
                    },
                    null,
                    2
                  )
                );
              }}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs text-zinc-200"
            >
              Generate Sample JSON from Current Pattern
            </button>
          </div>
          <textarea
            rows={12}
            value={bulkJsonText}
            onChange={(e) => setBulkJsonText(e.target.value)}
            placeholder='{"theatreId": "...", "screens": [{"screenName": "Screen 1", "screenPosition": "front", "numberingDirection": "ltr", "tiers": [...]}]}'
            spellCheck={false}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-900 p-3 font-mono text-xs text-white"
          />
          <button
            type="button"
            disabled={saving || !bulkJsonText.trim()}
            onClick={handleBulkImport}
            className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-black disabled:opacity-50"
          >
            {saving ? "Importing..." : "Bulk Import Screens (D1 Batch)"}
          </button>
        </div>
      )}

      {message && <p className="text-sm text-amber-400">{message}</p>}
    </div>
  );
}
