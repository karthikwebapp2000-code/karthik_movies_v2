-- KARTHIK.MOVIES V2 — Seed All 28 Indian States & 8 Union Territories + Permitted Data Sources
-- Safe to re-run (uses INSERT OR IGNORE).

INSERT OR IGNORE INTO states (id, name, slug, type) VALUES
  ('AP', 'Andhra Pradesh', 'andhra-pradesh', 'STATE'),
  ('AR', 'Arunachal Pradesh', 'arunachal-pradesh', 'STATE'),
  ('AS', 'Assam', 'assam', 'STATE'),
  ('BR', 'Bihar', 'bihar', 'STATE'),
  ('CG', 'Chhattisgarh', 'chhattisgarh', 'STATE'),
  ('GA', 'Goa', 'goa', 'STATE'),
  ('GJ', 'Gujarat', 'gujarat', 'STATE'),
  ('HR', 'Haryana', 'haryana', 'STATE'),
  ('HP', 'Himachal Pradesh', 'himachal-pradesh', 'STATE'),
  ('JH', 'Jharkhand', 'jharkhand', 'STATE'),
  ('KA', 'Karnataka', 'karnataka', 'STATE'),
  ('KL', 'Kerala', 'kerala', 'STATE'),
  ('MP', 'Madhya Pradesh', 'madhya-pradesh', 'STATE'),
  ('MH', 'Maharashtra', 'maharashtra', 'STATE'),
  ('MN', 'Manipur', 'manipur', 'STATE'),
  ('ML', 'Meghalaya', 'meghalaya', 'STATE'),
  ('MZ', 'Mizoram', 'mizoram', 'STATE'),
  ('NL', 'Nagaland', 'nagaland', 'STATE'),
  ('OD', 'Odisha', 'odisha', 'STATE'),
  ('PB', 'Punjab', 'punjab', 'STATE'),
  ('RJ', 'Rajasthan', 'rajasthan', 'STATE'),
  ('SK', 'Sikkim', 'sikkim', 'STATE'),
  ('TN', 'Tamil Nadu', 'tamil-nadu', 'STATE'),
  ('TG', 'Telangana', 'telangana', 'STATE'),
  ('TR', 'Tripura', 'tripura', 'STATE'),
  ('UP', 'Uttar Pradesh', 'uttar-pradesh', 'STATE'),
  ('UK', 'Uttarakhand', 'uttarakhand', 'STATE'),
  ('WB', 'West Bengal', 'west-bengal', 'STATE'),
  ('AN', 'Andaman and Nicobar Islands', 'andaman-and-nicobar-islands', 'UNION_TERRITORY'),
  ('CH', 'Chandigarh', 'chandigarh', 'UNION_TERRITORY'),
  ('DN', 'Dadra and Nagar Haveli and Daman and Diu', 'dadra-nagar-haveli-daman-diu', 'UNION_TERRITORY'),
  ('DL', 'Delhi', 'delhi', 'UNION_TERRITORY'),
  ('JK', 'Jammu and Kashmir', 'jammu-and-kashmir', 'UNION_TERRITORY'),
  ('LA', 'Ladakh', 'ladakh', 'UNION_TERRITORY'),
  ('LD', 'Lakshadweep', 'lakshadweep', 'UNION_TERRITORY'),
  ('PY', 'Puducherry', 'puducherry', 'UNION_TERRITORY');

INSERT OR IGNORE INTO data_sources (id, name, source_type, license_name, attribution_text, terms_url) VALUES
  (
    'osm_overpass',
    'OpenStreetMap (Overpass API)',
    'OPEN_DATA',
    'ODbL-1.0',
    '© OpenStreetMap contributors (ODbL)',
    'https://www.openstreetmap.org/copyright'
  ),
  (
    'operator_submission',
    'Verified Cinema Operator Submission',
    'OPERATOR',
    'OPERATOR_GRANTED',
    'Submitted directly by cinema operator',
    NULL
  ),
  (
    'manual_admin',
    'Admin Verified Entry',
    'MANUAL_ADMIN',
    'INTERNAL_VERIFIED',
    'Verified by KARTHIK.MOVIES administration',
    NULL
  );
