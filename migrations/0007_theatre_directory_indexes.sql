-- Add direct lookup indexes for India-wide theatre directory filters and ordering.
CREATE INDEX IF NOT EXISTS idx_theatres_state_name ON theatres (state);
CREATE INDEX IF NOT EXISTS idx_theatres_city_name ON theatres (city);
CREATE INDEX IF NOT EXISTS idx_theatres_name ON theatres (name);
