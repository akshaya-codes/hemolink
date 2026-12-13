# API guide

Base URL: `http://127.0.0.1:8000/api`. All endpoints except login/health require the `hemolink_session` HttpOnly cookie. Mutations require JSON content type and the `X-CSRF-Token` returned by login or `/auth/me`. Viewers cannot mutate; hospital changes/manual expiry require Admin. Browser origins are allowlisted.

## Routes

| Method     | Path                                                     | Purpose                                                              |
| ---------- | -------------------------------------------------------- | -------------------------------------------------------------------- |
| GET        | `/health`                                                | PostgreSQL and MongoDB connectivity                                  |
| POST       | `/auth/login`                                            | Email/password → user, CSRF token, session cookie                    |
| GET        | `/auth/me`                                               | Current user and CSRF token                                          |
| POST       | `/auth/logout`                                           | Invalidate session                                                   |
| GET / POST | `/hospitals`                                             | List / create hospital (create: Admin)                               |
| PATCH      | `/hospitals/:id`                                         | Edit full hospital record (Admin)                                    |
| GET        | `/inventory`                                             | Eight-group live stock summary                                       |
| GET        | `/bags?blood_type=O%2B&status=available`                 | Filtered bag register, up to 1,000                                   |
| POST       | `/bags`                                                  | Receive 1–100 units, generate barcodes and audit                     |
| PATCH      | `/bags/:id`                                              | Set available or quarantined; dispatched/expired protected           |
| POST       | `/inventory/expire`                                      | Run expiry pass (Admin)                                              |
| POST       | `/dispatch`                                              | FEFO stock allocation or donor fallback; retry key required          |
| GET        | `/requests`                                              | Latest 500 request summaries                                         |
| GET        | `/requests/:id`                                          | Persisted request/response, viewer redaction                         |
| POST       | `/requests/:id/retry-matching`                           | Refresh donor search for a shortage/outage request                   |
| GET / POST | `/donors`                                                | List up to 500 / create donor                                        |
| PATCH      | `/donors/:id`                                            | Edit full donor record; MongoDB ObjectId                             |
| GET        | `/donors/nearby/:hospitalId?blood_type=O-`               | Nearby matching donors, 10→25 km                                     |
| POST       | `/requests/:id/alerts`                                   | Record deduplicated alert simulations for current consenting matches |
| GET        | `/alerts`                                                | Latest 500 simulated alerts                                          |
| GET        | `/audit?blood_type=O-`                                   | Latest 500 inventory events                                          |
| GET        | `/dashboard`                                             | Stock/request/donor counts and seven-day trend                       |
| GET        | `/reports`                                               | Hospital activity and request outcomes                               |
| GET        | `/export/inventory`, `/export/requests`, `/export/audit` | CSV attachment                                                       |
| GET        | `/events`                                                | Cookie-authenticated SSE connection/update events                    |

POST/PATCH validation is strict; extra fields are rejected. Encode `+` in URL query strings as `%2B`. IDs are numeric for PostgreSQL records and hexadecimal ObjectIds for donors.

## Example dispatch

```http
POST /api/dispatch
Content-Type: application/json
X-CSRF-Token: <token returned by login>
Idempotency-Key: <fresh UUID for this request>
Cookie: hemolink_session=<session>

{
  "hospital_id": 1,
  "blood_type": "O-",
  "quantity_requested": 2,
  "priority": "emergency",
  "notes": "Synthetic demonstration request"
}
```

Quantity is 1–100. Blood type is one of A+/A−/B+/B−/AB+/AB−/O+/O− (ASCII minus in API values). Priority is emergency/urgent/routine; notes are capped at 500 characters. Retrying the same payload with the same key returns the saved result plus `replayed: true`. Changing its payload causes 409; a key owned by another account causes 403. An uncertain network response should be retried with the same key.

| HTTP / outcome                          | Meaning                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------- |
| 200 `dispatched`                        | All requested units and audit committed; `bags` lists allocation                         |
| 200 `awaiting_donors`                   | Insufficient stock, rolled back; matching donors returned                                |
| 200 `no_donors`                         | Insufficient stock; no available, consenting exact-group matches within 25 km            |
| 503 `matching_unavailable`              | Shortage rollback completed; MongoDB discovery failed; retry from history                |
| 400 / 401 / 403 / 404 / 409 / 415 / 429 | Invalid payload, auth, permission, missing record, conflict, content type, or rate limit |
| 500                                     | Unexpected service failure; stock transaction rolls back, retry with same key            |

## Other mutation payloads

```json
{ "blood_type": "AB+", "quantity": 2, "collected_date": "2026-10-08", "expiry_date": "2026-11-01" }
```

```json
{
  "name": "Demo Hospital",
  "location_text": "Vellore",
  "contact_info": "Demo contact",
  "longitude": 79.1333,
  "latitude": 12.9249,
  "active": true
}
```

```json
{
  "name": "Synthetic Donor",
  "blood_group": "O-",
  "phone": "+919000001234",
  "longitude": 79.1333,
  "latitude": 12.9349,
  "city": "Vellore",
  "available": true,
  "consent_to_contact": true,
  "health_flags": {
    "last_donated": "2026-03-01",
    "medications": [],
    "hemoglobin_level": 14.1,
    "notes": "Synthetic demonstration"
  }
}
```

Dates in these examples are illustrative; use valid nonfuture collection/last-donation dates and nonexpired receipt expiry dates at execution time. Donor health fields accept the schema's optional values; the UI normalizes blank fields before submission.

Ordinary errors return `error`, `code`, and a trace `request_id` (UUID, distinct from a numeric blood request ID). Internal stack traces are logged server-side and hidden from clients. Login allows 30 attempts per 15 minutes per address; mutations allow 120/minute. Sessions last eight hours. Data changes trigger SSE invalidation so the interface refetches relevant state.
