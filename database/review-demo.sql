-- Run against PostgreSQL database postgres on 127.0.0.1:55432.
-- All statements are read-only. Use the site to create demonstration records.
BEGIN READ ONLY;
SET LOCAL TIME ZONE 'Asia/Kolkata';

-- 1. Current unexpired inventory: grouping and conditional aggregation.
SELECT blood_type,
       count(*) AS total_units,
       count(*) FILTER (WHERE is_available AND expiry_date >= CURRENT_DATE) AS usable_units,
       count(*) FILTER (WHERE status = 'dispatched') AS dispatched_units
FROM blood_bags GROUP BY blood_type ORDER BY blood_type;

-- 2. FEFO candidates. Change O- to your demonstration group's value.
-- This inspection does not take row locks or allocate stock.
SELECT bag_id,barcode,blood_type,expiry_date,status
FROM blood_bags
WHERE blood_type='O-' AND is_available AND expiry_date >= CURRENT_DATE
ORDER BY expiry_date ASC,bag_id ASC;

-- 3. Latest requests and hospital relationship.
SELECT r.request_id,h.name AS hospital,r.blood_type,r.quantity_requested,r.status,r.created_at
FROM requests r JOIN hospitals h ON h.hospital_id=r.hospital_id
ORDER BY r.request_id DESC LIMIT 20;

-- 4. Allocation proof: one dispensing audit row per successfully allocated unit.
SELECT r.request_id,h.name AS hospital,r.quantity_requested,r.status,
       count(a.event_id) AS dispatched_audit_rows,
       coalesce(string_agg(b.barcode, ', ' ORDER BY b.expiry_date,b.bag_id),'') AS barcodes
FROM requests r JOIN hospitals h ON h.hospital_id=r.hospital_id
LEFT JOIN audit_events a ON a.request_id=r.request_id AND a.event_type='dispatched'
LEFT JOIN blood_bags b ON b.bag_id=a.bag_id
GROUP BY r.request_id,h.name ORDER BY r.request_id DESC LIMIT 20;

-- 5. Saved shortage response: SQL JSONB data.
SELECT request_id,status,response_json->>'inventory_rolled_back' AS inventory_rolled_back,
       response_json->>'radius_km' AS search_radius_km
FROM requests WHERE status <> 'dispatched' ORDER BY request_id DESC LIMIT 20;

-- 6. Primary keys, foreign keys, checks and uniqueness from the system catalog.
SELECT t.relname AS table_name,c.conname,pg_get_constraintdef(c.oid) AS definition
FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
JOIN pg_namespace n ON n.oid=t.relnamespace
WHERE n.nspname='public' ORDER BY t.relname,c.conname;

-- 7. B-tree, composite and partial indexes.
SELECT tablename,indexname,indexdef FROM pg_indexes
WHERE schemaname='public' ORDER BY tablename,indexname;
COMMIT;
