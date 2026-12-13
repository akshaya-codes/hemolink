# Feature coverage checklist

Specification sources: the user's blood-bank master specification and Review 1 narrative, plus the supplied academic report templates. Source documents supply project requirements; the user's request authorizes implementation and verification. Narrative claims about grades, real SMS, or clinical approval are not implementation evidence.

Status: **Implemented + verified** means exercised by automated tests or the recorded browser workflow. **Provided / unverified** is called out separately.

| Requirement                                                | Status                                | Implementation / evidence                                                 |
| ---------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------- |
| Node.js / Express backend                                  | Implemented + verified                | `server/app.mjs`; Supertest API suite                                     |
| React working interface                                    | Implemented + verified                | `src/App.jsx`; production Vite build and screenshots                      |
| Tailwind styling                                           | Implemented + verified                | Vite Tailwind integration, responsive custom CSS                          |
| PostgreSQL inventory / hospitals / requests / audit        | Implemented + verified                | `database/schema.sql`; real PG integration tests                          |
| Primary keys, FKs, checks, unique constraints              | Implemented + verified                | Composite bag/type and request/hospital FKs; corruption rejection test    |
| B-tree expiry index                                        | Implemented + verified                | `bags_expiry_btree`; schema migration                                     |
| Composite audit index `(blood_type, event_timestamp DESC)` | Implemented + verified                | `audit_type_recent`; schema migration                                     |
| MongoDB donor schema                                       | Implemented + verified                | `server/models.mjs`; donor CRUD tests                                     |
| Name, group, phone, location and health flags              | Implemented + verified                | Donor form/API; last donation, medications, hemoglobin, notes             |
| GeoJSON `[longitude, latitude]`                            | Implemented + verified                | Explicit named longitude/latitude inputs and schema/Zod bounds            |
| Mandatory `2dsphere` index                                 | Implemented + verified                | `Donor.init()`; actual MongoDB index inspection in tests                  |
| Exact supplied FEFO `SELECT ... LIMIT $2 FOR UPDATE`       | Implemented + verified                | `FEFO_SQL` in `server/dispatch.mjs`; exact-string test                    |
| BEGIN, sufficient stock update + dispensing audit + COMMIT | Implemented + verified                | FEFO and committed-ledger tests; browser request #1                       |
| Shortage ROLLBACK before MongoDB search                    | Implemented + verified                | Partial selection leaves all stock unchanged; browser request #2          |
| Mongo `$near` within 10 km                                 | Implemented + verified                | Actual server-side geospatial query; near donor test                      |
| Expand to 25 km only when 10 km has zero matches           | Implemented + verified                | Expansion test and browser request #3                                     |
| Explicit no-donor outcome                                  | Implemented + verified                | No matching consenting donors within 25 km test                           |
| Prevent duplicate allocation under concurrency             | Implemented + verified                | PG row locks + advisory locks; simultaneous last-bag/adequate-stock tests |
| PostgreSQL + MongoDB integration                           | Implemented + verified                | Real native PG18/Mongo7 processes; no mock-only database path             |
| Live inventory by blood group                              | Implemented + verified                | Inventory endpoints/cards, SSE invalidation, browser stock changes        |
| Emergency dispatch dashboard                               | Implemented + verified                | Hospital, exact group, quantity, priority, notes, result panel            |
| Donor map or list                                          | Implemented + verified (list)         | Donor cards and nearest donor list with distance and coordinates          |
| Faker-based sample data                                    | Implemented + verified                | Seeded random generator; 64 donors, 70 initial bags, 4 hospitals          |
| Error handling middleware                                  | Implemented + verified                | Validation/DB errors, trace ID; injected failure tests                    |
| Expiry handling                                            | Implemented + verified                | Scheduled job, pre-query expiry pass, audit, manual admin action          |
| Docker Compose for PG/Mongo/app                            | Provided / runtime unverified         | `compose.yaml`, Dockerfile, health checks; Docker absent locally          |
| Complete source / database setup / setup instructions      | Delivered                             | Repository, SQL schema, Mongo model, seed, README, launcher               |
| Tests and workflow verification                            | Delivered                             | 8 unit + 25 integration passes, browser evidence                          |
| Feature coverage / incomplete items identified             | Delivered                             | This file and README scope section                                        |
| Review 1 and full report content                           | Delivered (Markdown)                  | ER/workflow diagrams, screenshots (report kept outside the repository)     |
| Word template formatting and page minima                   | Not delivered as a formatted artifact | No rendered/page-verified DOCX/PDF; Markdown content is editable          |

## Practical enhancements

An illustrated project and website guide is available in `docs/PROJECT_AND_SITE_GUIDE.md`. It explains all nine main pages, their forms and actions, database behavior, setup, testing, and scope limits. The native site and all 33 tests passed rechecks on 17 October 2026. This guide does not replace a university-template-formatted academic submission.

- [x] Admin / staff / viewer permissions and masked viewer contact information.
- [x] Salted scrypt passwords, hashed session tokens, HttpOnly cookies, CSRF checks, origin validation, security headers, login/mutation rate limits.
- [x] Idempotency keys prevent duplicate deduction after retries; concurrent same-key tests pass.
- [x] Available/consenting donor filtering and consent recheck before simulated alerts.
- [x] Retry donor matching from saved request history after MongoDB failure.
- [x] Bag receipt with unique barcodes, quarantine/release, and atomic stock audit.
- [x] Hospital and donor create/edit; inactive hospitals retain history.
- [x] Search, filters, saved request details, hospital activity, outcome chart, seven-day trend.
- [x] CSV exports with spreadsheet formula escaping.
- [x] Alert simulation log with request/donor deduplication; no external messages.
- [x] Responsive layout, labelled form controls, keyboard-capable native dialogs, live status feedback.
- [x] Persistent native local databases and isolated database tests with graceful cleanup.

## Deliberate scope boundaries

No partial stock dispatch: a shortage leaves all selected units available. No cross-group transfusion substitutions. Donor health flags are not treated as automatic clinical approval. Mongo donor references in alert history are snapshots rather than SQL-enforceable foreign keys. SQL allocation and Mongo discovery are sequential operations, not a distributed transaction. Real messaging, hosted deployment, production operations, and report page-layout certification remain outside the verified delivery.
