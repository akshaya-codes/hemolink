# Architecture and database design

## System flow

```mermaid
flowchart TD
 UI[React / Tailwind interface] --> API[Express API: sessions, roles, CSRF, validation]
 API --> PG[(PostgreSQL: physical stock and history)]
 API --> MG[(MongoDB: donor profiles and geospatial index)]
 API --> SSE[Server-sent update events]
 SSE --> UI
 API --> EXP[Scheduled expiry job]
 EXP --> PG
 API --> REQ[Persist request and idempotency key]
 REQ --> TX[BEGIN: serialize blood group and lock FEFO rows]
 TX --> ENOUGH{Enough valid bags?}
 ENOUGH -->|Yes| UPDATE[Mark bags dispatched / insert audit / save response]
 UPDATE --> COMMIT[COMMIT]
 ENOUGH -->|No| ROLLBACK[ROLLBACK allocation transaction]
 ROLLBACK --> NEAR[MongoDB near query: 10 km / exact group / consent]
 NEAR --> EMPTY{Zero donors?}
 EMPTY -->|Yes| FAR[Expand to 25 km]
 EMPTY -->|No| RESULT[Store donor response in PostgreSQL]
 FAR --> RESULT
 RESULT --> UI
 COMMIT --> UI
```

The request record is committed before the allocation transaction so shortage and failure history can survive a rollback. A PostgreSQL session advisory lock serializes retries of that request and remains held while MongoDB discovery occurs. An additional transaction advisory lock serializes allocations of the same blood group. Different blood groups can allocate independently. The specified row-locking query remains unchanged.

Successful bag updates, dispensing events, and the final response are one SQL transaction. A shortage rolls back that transaction before any MongoDB query. Its donor response is then stored separately. A MongoDB outage records `matching_unavailable`; physical stock remains intact, and the history screen can retry discovery. A SQL error leaves a pending request retryable with the same idempotency key.

## Relational ER diagram

```mermaid
erDiagram
 APP_USERS ||--o{ SESSIONS : authenticates
 APP_USERS ||--o{ REQUESTS : creates
 APP_USERS ||--o{ AUDIT_EVENTS : acts
 HOSPITALS ||--o{ REQUESTS : requests
 HOSPITALS ||--o{ AUDIT_EVENTS : receives
 BLOOD_BAGS ||--o{ AUDIT_EVENTS : records
 REQUESTS ||--o{ AUDIT_EVENTS : allocates
 REQUESTS ||--o{ ALERT_SIMULATIONS : simulates
 APP_USERS {
  bigint user_id PK
  text email UK
  text password_hash
  text role
 }
 HOSPITALS {
  bigint hospital_id PK
  text name
  float longitude
  float latitude
  boolean active
 }
 BLOOD_BAGS {
  bigint bag_id PK
  text barcode UK
  text blood_type
  date collected_date
  date expiry_date
  boolean is_available
  text status
 }
 REQUESTS {
  bigint request_id PK
  bigint hospital_id FK
  bigint created_by FK
  text blood_type
  int quantity_requested
  text idempotency_key UK
  text status
  jsonb response_json
 }
 AUDIT_EVENTS {
  bigint event_id PK
  bigint bag_id FK
  bigint request_id FK
  bigint hospital_id FK
  text blood_type
  text event_type
  timestamptz event_timestamp
 }
 ALERT_SIMULATIONS {
  bigint alert_id PK
  bigint request_id FK
  text donor_id
  text phone_masked
  text status
 }
```

The allocation relationship between requests and bags is represented by **audit_events**, which carries both foreign keys. It is not a direct hospital→bag or request→bag foreign key. A unique partial index permits at most one `dispatched` audit event per bag. Composite foreign keys ensure the audit group matches the bag and the audit hospital matches its request. Other events such as receipt and expiry do not require a hospital/request.

### Normalization and indexes

Physical units, hospitals, users, and requests have separate keys. Core relational facts are stored in normalized tables. `response_json` intentionally snapshots the response for idempotent replay, including donor matches at the time of discovery. Donor changes do not rewrite historical responses; alert simulation rechecks current consent and availability.

`blood_bags(expiry_date)` is a B-tree. A partial `(blood_type, expiry_date) WHERE is_available` index supports FEFO. `audit_events(blood_type, event_timestamp DESC)` supports recent history per group. Unique keys protect barcodes, request retry keys, and duplicate alert simulations. Queries on a tiny seeded dataset may legitimately use a sequential scan; index existence is not a benchmark claim.

## MongoDB document model

```json
{
  "name": "Synthetic Donor",
  "blood_group": "O-",
  "phone": "+919000001234",
  "location": { "type": "Point", "coordinates": [79.1333, 12.9349] },
  "city": "Vellore",
  "available": true,
  "consent_to_contact": true,
  "health_flags": {
    "last_donated": "2026-03-01T00:00:00.000Z",
    "medications": [],
    "hemoglobin_level": 14.1,
    "notes": "Synthetic profile; confirm suitability before donation."
  }
}
```

`location` has a mandatory `2dsphere` index. Coordinates always use longitude before latitude. `$near` returns nearest first, with `$maxDistance` expressed in meters. Matching filters exact group, availability, and contact consent; an empty 10,000 m search triggers a 25,000 m search. Each response caps at 100 nearby matches. Haversine distance is added for display; discovery itself is performed by MongoDB.

Health fields are flexible embedded metadata with typed validation. They do not grant clinical eligibility. Alert history stores the MongoDB donor ID as a string and a masked contact snapshot; there is no cross-database foreign key or distributed commit protocol.

## Modules

| Module           | Responsibility                                                            |
| ---------------- | ------------------------------------------------------------------------- |
| `app.mjs`        | HTTP routes, auth/roles, request security, exports, SSE, error middleware |
| `dispatch.mjs`   | FEFO transaction, row/advisory locks, retry key, rollback/fallback        |
| `inventory.mjs`  | Receipt, expiry, quarantine/release, audit writes                         |
| `matching.mjs`   | Actual MongoDB nearby search and radius expansion                         |
| `models.mjs`     | Mongoose donor schema and indexes                                         |
| `validation.mjs` | Payload schemas and calendar/coordinate bounds                            |
| `security.mjs`   | Password hashing, random tokens, token hashes, phone masking              |
| `db.mjs`         | Pools, Mongo connection, schema migration, IST connection settings        |
| `scripts`        | Faker seed, portable databases, initialization, test isolation            |
| `App.jsx`        | Nine interface modules, dialogs, live refresh, dispatch results           |

The app uses one process-local SSE event bus. Multi-instance deployment would require an external event broker. No polling benchmark or high-volume availability claim has been measured.
