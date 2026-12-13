BEGIN;
CREATE TABLE IF NOT EXISTS schema_migrations(version integer PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now());
INSERT INTO schema_migrations VALUES(1,now()) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS app_users(user_id bigserial PRIMARY KEY,name text NOT NULL,email text UNIQUE NOT NULL,password_hash text NOT NULL,role text NOT NULL CHECK(role IN ('admin','operator','viewer')),active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions(token_hash text PRIMARY KEY,user_id bigint NOT NULL REFERENCES app_users(user_id),csrf_token text NOT NULL,expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS hospitals(hospital_id bigserial PRIMARY KEY,name text NOT NULL CHECK(length(name)>=2),location_text text NOT NULL,contact_info text NOT NULL,longitude double precision NOT NULL CHECK(longitude BETWEEN -180 AND 180),latitude double precision NOT NULL CHECK(latitude BETWEEN -90 AND 90),active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS blood_bags(
 bag_id bigserial PRIMARY KEY,barcode text NOT NULL UNIQUE,blood_type text NOT NULL CHECK(blood_type IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
 collected_date date NOT NULL,expiry_date date NOT NULL CHECK(expiry_date>=collected_date),is_available boolean NOT NULL DEFAULT true,
 status text NOT NULL DEFAULT 'available' CHECK(status IN ('available','dispatched','expired','quarantined')),created_at timestamptz NOT NULL DEFAULT now(),CHECK(is_available=(status='available')),UNIQUE(bag_id,blood_type)
);
CREATE INDEX IF NOT EXISTS bags_expiry_btree ON blood_bags USING btree(expiry_date);
CREATE INDEX IF NOT EXISTS bags_fefo_available ON blood_bags(blood_type,expiry_date) WHERE is_available;
CREATE TABLE IF NOT EXISTS requests(
 request_id bigserial PRIMARY KEY,hospital_id bigint NOT NULL REFERENCES hospitals(hospital_id),blood_type text NOT NULL CHECK(blood_type IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
 quantity_requested integer NOT NULL CHECK(quantity_requested BETWEEN 1 AND 100),priority text NOT NULL DEFAULT 'emergency' CHECK(priority IN ('emergency','urgent','routine')),notes text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','dispatched','awaiting_donors','no_donors','matching_unavailable')),
 idempotency_key text NOT NULL UNIQUE,created_by bigint NOT NULL REFERENCES app_users(user_id),created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz,response_json jsonb,response_status integer,UNIQUE(request_id,hospital_id)
);
CREATE TABLE IF NOT EXISTS audit_events(
 event_id bigserial PRIMARY KEY,bag_id bigint NOT NULL,hospital_id bigint REFERENCES hospitals(hospital_id),request_id bigint,blood_type text NOT NULL,
 event_type text NOT NULL CHECK(event_type IN ('received','dispatched','expired','quarantined','released')),event_timestamp timestamptz NOT NULL DEFAULT now(),actor_id bigint REFERENCES app_users(user_id),details jsonb NOT NULL DEFAULT '{}',
 FOREIGN KEY(bag_id,blood_type) REFERENCES blood_bags(bag_id,blood_type),FOREIGN KEY(request_id,hospital_id) REFERENCES requests(request_id,hospital_id),CHECK(event_type!='dispatched' OR (request_id IS NOT NULL AND hospital_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS audit_type_recent ON audit_events(blood_type,event_timestamp DESC);
CREATE UNIQUE INDEX IF NOT EXISTS one_dispatch_per_bag ON audit_events(bag_id) WHERE event_type='dispatched';
CREATE INDEX IF NOT EXISTS request_recent ON requests(created_at DESC);
CREATE TABLE IF NOT EXISTS alert_simulations(alert_id bigserial PRIMARY KEY,request_id bigint NOT NULL REFERENCES requests(request_id),donor_id text NOT NULL,donor_name text NOT NULL,phone_masked text NOT NULL,message text NOT NULL,status text NOT NULL DEFAULT 'simulated' CHECK(status='simulated'),simulated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(request_id,donor_id));
COMMIT;
