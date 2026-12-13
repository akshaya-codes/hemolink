-- Read-only demonstration queries after running the executable Faker seed.
-- All application connections use Asia/Kolkata for CURRENT_DATE.
SELECT blood_type, count(*) FILTER (WHERE is_available) AS available_units
FROM blood_bags GROUP BY blood_type ORDER BY blood_type;

SELECT barcode, blood_type, expiry_date, status
FROM blood_bags ORDER BY expiry_date, bag_id;

SELECT r.request_id, h.name, r.blood_type, r.quantity_requested, r.status
FROM requests r JOIN hospitals h USING (hospital_id)
ORDER BY r.created_at DESC;

SELECT a.event_timestamp, b.barcode, a.blood_type, a.event_type, h.name
FROM audit_events a JOIN blood_bags b USING (bag_id)
LEFT JOIN hospitals h ON h.hospital_id = a.hospital_id
ORDER BY a.event_timestamp DESC;

SELECT indexname, indexdef FROM pg_indexes
WHERE tablename IN ('blood_bags', 'audit_events') ORDER BY indexname;

-- Exact required selection; execute only inside the application's transaction.
-- SELECT * FROM blood_bags WHERE blood_type = $1 AND is_available = TRUE
-- ORDER BY expiry_date ASC LIMIT $2 FOR UPDATE;
