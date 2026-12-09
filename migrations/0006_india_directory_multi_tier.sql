-- KARTHIK.MOVIES V2 — India-Wide Static Theatre Directory & Multi-Tier Seat Layout Schema
-- Safely extends theatres, screens, and adds seat_layouts without dropping existing data.
-- Zero showtime or ticket price dependencies.

-- 1. Extend theatres for India-wide OSM directory, coordinates, seat-map status & demand tracking
-- Note: SQLite does not support `ALTER TABLE ... ADD COLUMN ... UNIQUE`, so osm_id uniqueness is
-- enforced via the unique index `idx_theatres_osm_id` (which allows multiple NULLs and supports ON CONFLICT(osm_id)).
ALTER TABLE theatres ADD COLUMN osm_id TEXT;
ALTER TABLE theatres ADD COLUMN state TEXT;
ALTER TABLE theatres ADD COLUMN district TEXT;
ALTER TABLE theatres ADD COLUMN city TEXT;
ALTER TABLE theatres ADD COLUMN lat REAL;
ALTER TABLE theatres ADD COLUMN lng REAL;
ALTER TABLE theatres ADD COLUMN has_seat_map INTEGER NOT NULL DEFAULT 0 CHECK (has_seat_map IN (0, 1));
ALTER TABLE theatres ADD COLUMN request_count INTEGER NOT NULL DEFAULT 0 CHECK (request_count >= 0);

-- Backfill newly added columns for any pre-existing theatre rows
UPDATE theatres
SET
  osm_id = COALESCE(osm_id, CASE WHEN data_source_id = 'osm_overpass' THEN source_record_id ELSE NULL END),
  lat = COALESCE(lat, latitude),
  lng = COALESCE(lng, longitude),
  state = COALESCE(state, (SELECT s.name FROM states s WHERE s.id = theatres.state_id)),
  city = COALESCE(city, (SELECT c.name FROM cities c WHERE c.id = theatres.city_id)),
  district = COALESCE(district, (SELECT d.name FROM districts d WHERE d.id = theatres.district_id));

UPDATE theatres
SET has_seat_map = 1
WHERE EXISTS (
  SELECT 1 FROM screens sc
  WHERE sc.theatre_id = theatres.id
    AND sc.is_active = 1
    AND sc.active_layout_version_id IS NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_theatres_osm_id ON theatres (osm_id);
CREATE INDEX IF NOT EXISTS idx_theatres_state ON theatres (state);
CREATE INDEX IF NOT EXISTS idx_theatres_city ON theatres (city);
CREATE INDEX IF NOT EXISTS idx_theatres_has_seat_map ON theatres (has_seat_map);
CREATE INDEX IF NOT EXISTS idx_theatres_request_count ON theatres (request_count);

-- 2. Extend screens and create seat_layouts for static multi-tier JSON layouts
ALTER TABLE screens ADD COLUMN screen_position TEXT NOT NULL DEFAULT 'front';
ALTER TABLE screens ADD COLUMN numbering_direction TEXT NOT NULL DEFAULT 'ltr';
ALTER TABLE screens ADD COLUMN layout_json TEXT;

CREATE TABLE IF NOT EXISTS seat_layouts (
  id TEXT PRIMARY KEY,
  screen_id TEXT NOT NULL UNIQUE REFERENCES screens(id) ON DELETE CASCADE,
  theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
  screen_name TEXT NOT NULL,
  screen_position TEXT NOT NULL DEFAULT 'front',
  numbering_direction TEXT NOT NULL DEFAULT 'ltr' CHECK (numbering_direction IN ('ltr', 'rtl')),
  layout_json TEXT NOT NULL,
  total_seats INTEGER NOT NULL DEFAULT 0 CHECK (total_seats >= 0),
  created_by_uid TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_seat_layouts_theatre ON seat_layouts (theatre_id);
