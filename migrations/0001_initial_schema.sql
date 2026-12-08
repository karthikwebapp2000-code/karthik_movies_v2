-- KARTHIK.MOVIES V2 — Stage 2 Initial D1 (SQLite) Schema
-- Supports all Indian States & UTs, verified theatre catalogue, ODbL/source attribution,
-- staging/deduplication pipeline, flexible per-screen seating, movies, showtimes, and audit logs.

PRAGMA foreign_keys = ON;

-- 1. Geographic Hierarchy (India)
CREATE TABLE IF NOT EXISTS states (
  id TEXT PRIMARY KEY,              -- e.g. 'TN', 'MH', 'DL'
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('STATE', 'UNION_TERRITORY')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS districts (
  id TEXT PRIMARY KEY,
  state_id TEXT NOT NULL REFERENCES states(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (state_id, slug)
);

CREATE TABLE IF NOT EXISTS cities (
  id TEXT PRIMARY KEY,
  state_id TEXT NOT NULL REFERENCES states(id) ON DELETE RESTRICT,
  district_id TEXT REFERENCES districts(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  latitude REAL,
  longitude REAL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (state_id, slug)
);

-- 2. Data Sources & Attribution (OSM ODbL, Operator Submissions, Licensed Feeds)
CREATE TABLE IF NOT EXISTS data_sources (
  id TEXT PRIMARY KEY,              -- e.g. 'osm_overpass', 'operator_submission'
  name TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('OPEN_DATA', 'OPERATOR', 'LICENSED_API', 'MANUAL_ADMIN')),
  license_name TEXT NOT NULL,       -- e.g. 'ODbL-1.0'
  attribution_text TEXT NOT NULL,
  terms_url TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. Theatres (Published + Pending/Rejected with Strict Verification Gate)
CREATE TABLE IF NOT EXISTS theatres (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  state_id TEXT NOT NULL REFERENCES states(id) ON DELETE RESTRICT,
  district_id TEXT REFERENCES districts(id) ON DELETE SET NULL,
  city_id TEXT NOT NULL REFERENCES cities(id) ON DELETE RESTRICT,
  area TEXT,
  address TEXT NOT NULL,
  postal_code TEXT,
  latitude REAL,
  longitude REAL,
  operator_name TEXT,
  cinema_type TEXT NOT NULL CHECK (
    cinema_type IN ('MULTIPLEX', 'SINGLE_SCREEN', 'PREMIUM', 'LUXURY', 'IMAX', '4DX', 'INDEPENDENT', 'RURAL')
  ),
  screen_count INTEGER NOT NULL DEFAULT 1 CHECK (screen_count >= 1),
  facilities_json TEXT NOT NULL DEFAULT '[]',
  accessibility_json TEXT NOT NULL DEFAULT '{}',
  contact_json TEXT NOT NULL DEFAULT '{}',
  data_source_id TEXT NOT NULL REFERENCES data_sources(id) ON DELETE RESTRICT,
  source_record_id TEXT,
  source_attribution TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
  verified_by_uid TEXT,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_theatres_search
  ON theatres (verification_status, state_id, city_id, cinema_type);
CREATE INDEX IF NOT EXISTS idx_theatres_normalized
  ON theatres (normalized_name, city_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_theatres_source_unique
  ON theatres (data_source_id, source_record_id)
  WHERE source_record_id IS NOT NULL;

-- 4. Screens & Versioned Seat Layouts
CREATE TABLE IF NOT EXISTS screens (
  id TEXT PRIMARY KEY,
  theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  screen_type TEXT NOT NULL DEFAULT '2D',   -- '2D', '3D', 'IMAX', '4DX', 'DOLBY_ATMOS'
  orientation TEXT NOT NULL DEFAULT 'FRONT_SCREEN',
  total_seats INTEGER NOT NULL DEFAULT 0 CHECK (total_seats >= 0),
  active_layout_version_id TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_screens_theatre ON screens (theatre_id, is_active);

CREATE TABLE IF NOT EXISTS seat_layout_versions (
  id TEXT PRIMARY KEY,
  screen_id TEXT NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  rows_count INTEGER NOT NULL CHECK (rows_count >= 1),
  cols_count INTEGER NOT NULL CHECK (cols_count >= 1),
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (screen_id, version_number)
);

CREATE TABLE IF NOT EXISTS seats (
  id TEXT PRIMARY KEY,
  layout_version_id TEXT NOT NULL REFERENCES seat_layout_versions(id) ON DELETE CASCADE,
  row_label TEXT NOT NULL,
  seat_number TEXT NOT NULL,
  seat_code TEXT NOT NULL,          -- e.g. 'A1', 'J14'
  grid_row INTEGER NOT NULL CHECK (grid_row >= 0),
  grid_col INTEGER NOT NULL CHECK (grid_col >= 0),
  category TEXT NOT NULL CHECK (
    category IN ('REGULAR', 'PREMIUM', 'RECLINER', 'VIP', 'COUPLE', 'WHEELCHAIR')
  ),
  base_price_paise INTEGER CHECK (base_price_paise IS NULL OR base_price_paise >= 0),
  is_accessible INTEGER NOT NULL DEFAULT 0 CHECK (is_accessible IN (0, 1)),
  UNIQUE (layout_version_id, seat_code)
);

CREATE INDEX IF NOT EXISTS idx_seats_layout ON seats (layout_version_id, grid_row, grid_col);

-- 5. Movies, Providers & Showtimes
CREATE TABLE IF NOT EXISTS movies (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  original_title TEXT,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  poster_url TEXT,
  backdrop_url TEXT,
  languages_json TEXT NOT NULL DEFAULT '[]',
  genres_json TEXT NOT NULL DEFAULT '[]',
  cast_crew_json TEXT NOT NULL DEFAULT '[]',
  runtime_minutes INTEGER CHECK (runtime_minutes IS NULL OR runtime_minutes > 0),
  age_rating TEXT,                  -- e.g. 'U', 'UA', 'A'
  release_date TEXT,
  status TEXT NOT NULL DEFAULT 'coming_soon' CHECK (status IN ('now_showing', 'coming_soon', 'archived')),
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_movies_published ON movies (is_published, status, release_date);

CREATE TABLE IF NOT EXISTS provider_integrations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  provider_type TEXT NOT NULL CHECK (provider_type IN ('TICKETING_AGGREGATOR', 'CINEMA_DIRECT', 'PAYMENT_GATEWAY')),
  status TEXT NOT NULL DEFAULT 'UNCONFIGURED' CHECK (status IN ('UNCONFIGURED', 'SANDBOX', 'LIVE', 'DISABLED')),
  last_health_check_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS showtimes (
  id TEXT PRIMARY KEY,
  movie_id TEXT NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  theatre_id TEXT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
  screen_id TEXT NOT NULL REFERENCES screens(id) ON DELETE CASCADE,
  layout_version_id TEXT REFERENCES seat_layout_versions(id) ON DELETE SET NULL,
  starts_at TEXT NOT NULL,          -- ISO-8601 with +05:30 offset
  language TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT '2D',
  provider_id TEXT REFERENCES provider_integrations(id) ON DELETE SET NULL,
  external_showtime_id TEXT,
  external_booking_url TEXT,
  source_name TEXT NOT NULL,
  last_updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_showtimes_lookup
  ON showtimes (is_published, movie_id, theatre_id, starts_at);

-- 6. Ingestion Staging, History, Errors & Audit Trail
CREATE TABLE IF NOT EXISTS import_runs (
  id TEXT PRIMARY KEY,
  data_source_id TEXT NOT NULL REFERENCES data_sources(id) ON DELETE RESTRICT,
  triggered_by_uid TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('RUNNING', 'COMPLETED', 'FAILED')),
  records_fetched INTEGER NOT NULL DEFAULT 0,
  records_staged INTEGER NOT NULL DEFAULT 0,
  duplicates_flagged INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS theatre_staging (
  id TEXT PRIMARY KEY,
  import_run_id TEXT NOT NULL REFERENCES import_runs(id) ON DELETE CASCADE,
  data_source_id TEXT NOT NULL REFERENCES data_sources(id) ON DELETE RESTRICT,
  source_record_id TEXT NOT NULL,
  raw_payload_json TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  state_code TEXT,
  city_name TEXT,
  latitude REAL,
  longitude REAL,
  duplicate_of_theatre_id TEXT REFERENCES theatres(id) ON DELETE SET NULL,
  review_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_staging_review ON theatre_staging (review_status, import_run_id);

CREATE TABLE IF NOT EXISTS import_errors (
  id TEXT PRIMARY KEY,
  import_run_id TEXT NOT NULL REFERENCES import_runs(id) ON DELETE CASCADE,
  source_record_id TEXT,
  error_code TEXT NOT NULL,
  error_message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_uid TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
