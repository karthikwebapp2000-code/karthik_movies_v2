-- KARTHIK.MOVIES V2 — Stage 4 Seed: Major Indian Cities & Districts
-- Safe to re-run (uses INSERT OR IGNORE).

INSERT OR IGNORE INTO districts (id, state_id, name, slug) VALUES
  ('tn-chennai', 'TN', 'Chennai', 'chennai'),
  ('tn-madurai', 'TN', 'Madurai', 'madurai'),
  ('tn-coimbatore', 'TN', 'Coimbatore', 'coimbatore'),
  ('ka-bengaluru-urban', 'KA', 'Bengaluru Urban', 'bengaluru-urban'),
  ('mh-mumbai', 'MH', 'Mumbai', 'mumbai'),
  ('mh-pune', 'MH', 'Pune', 'pune'),
  ('tg-hyderabad', 'TG', 'Hyderabad', 'hyderabad'),
  ('kl-ernakulam', 'KL', 'Ernakulam', 'ernakulam'),
  ('dl-new-delhi', 'DL', 'New Delhi', 'new-delhi'),
  ('wb-kolkata', 'WB', 'Kolkata', 'kolkata'),
  ('rj-jaipur', 'RJ', 'Jaipur', 'jaipur'),
  ('gj-ahmedabad', 'GJ', 'Ahmedabad', 'ahmedabad');

INSERT OR IGNORE INTO cities (id, state_id, district_id, name, slug, latitude, longitude) VALUES
  ('city-chennai', 'TN', 'tn-chennai', 'Chennai', 'chennai', 13.0827, 80.2707),
  ('city-madurai', 'TN', 'tn-madurai', 'Madurai', 'madurai', 9.9252, 78.1198),
  ('city-coimbatore', 'TN', 'tn-coimbatore', 'Coimbatore', 'coimbatore', 11.0168, 76.9558),
  ('city-bengaluru', 'KA', 'ka-bengaluru-urban', 'Bengaluru', 'bengaluru', 12.9716, 77.5946),
  ('city-mumbai', 'MH', 'mh-mumbai', 'Mumbai', 'mumbai', 19.0760, 72.8777),
  ('city-pune', 'MH', 'mh-pune', 'Pune', 'pune', 18.5204, 73.8567),
  ('city-hyderabad', 'TG', 'tg-hyderabad', 'Hyderabad', 'hyderabad', 17.3850, 78.4867),
  ('city-kochi', 'KL', 'kl-ernakulam', 'Kochi', 'kochi', 9.9312, 76.2673),
  ('city-delhi', 'DL', 'dl-new-delhi', 'New Delhi', 'new-delhi', 28.6139, 77.2090),
  ('city-kolkata', 'WB', 'wb-kolkata', 'Kolkata', 'kolkata', 22.5726, 88.3639),
  ('city-jaipur', 'RJ', 'rj-jaipur', 'Jaipur', 'jaipur', 26.9124, 75.7873),
  ('city-ahmedabad', 'GJ', 'gj-ahmedabad', 'Ahmedabad', 'ahmedabad', 23.0225, 72.5714);
