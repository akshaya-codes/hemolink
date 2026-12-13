# Verification record

**Restoration recheck on 21 October 2026:** the production build, syntax checks, 8 unit tests and all 25 real-database integration tests passed. All nine main pages, the restored PostgreSQL table metadata, SQL dispatch JOIN, MongoDB documents/indexes and fixed nearby query were inspected in the browser; no console warnings/errors were captured. The read-only browser now displays the executed queries and actual constraints rather than presentation equivalents. The flowcharts reflect the implemented PostgreSQL/MongoDB split. The rehearsal script covers both sites side by side in eight pages. Current persistent demonstration records were preserved.

**Live DBMS demonstration on 21 October 2026:** the main site and separate read-only database browser started successfully. Health reported both PostgreSQL and MongoDB healthy. All ten principal authenticated read routes and all eight SQL table inspection routes returned successfully. MongoDB document/index inspection, nearby lookup, the dispatch JOIN and SQL DATE labels were verified. Two O-negative units were received; request 9 committed one earlier-expiring unit with its audit; request 10 rolled back a deliberate 100-unit shortage and returned eight matching donors within 10 km, with unchanged relevant bag states and zero dispensing audits. A synthetic donor was created, updated to unavailable, and excluded from nearby results. The live evidence is [recorded here](../output/demo/HemoLink_Live_Database_Evidence.json). All seven SELECT examples in `database/review-demo.sql` and the MongoDB grouping/index examples also ran successfully. This live demonstration is separate from the established full automated suite below; it does not claim a full suite rerun on 21 October.

**Recheck on 17 October 2026:** All 8 unit tests and 25 integration tests passed again. The local application was restarted successfully after an initial transient MongoDB connection reset. Both databases reported healthy, Admin login succeeded, and all nine main pages were inspected. Current screenshots and a 24-page illustrated project/site guide are included in the delivery. Browser navigation generated no captured console warnings/errors. The persistent demo data was preserved; older available units expired as expected.

Executed on **8–9 October 2026**, Windows, with Node.js 24.19.0, native PostgreSQL 18 binaries, and native MongoDB 7.0.24. Final tests and build passed on 9 October. The MongoDB runner's library name includes “memory server”; its configured persistent WiredTiger database is a real MongoDB process, not an in-memory API mock.

## Automated results

| Check                                  | Result                      | Evidence                                                        |
| -------------------------------------- | --------------------------- | --------------------------------------------------------------- |
| JavaScript syntax checks               | Pass                        | `pnpm check`                                                    |
| Production React build                 | Pass                        | Vite build creates `dist`                                       |
| Unit tests                             | **8 / 8 pass**              | [raw output](unit-test-results.txt)                             |
| Real-database integration tests        | **25 / 25 pass**            | [raw output](integration-test-results.txt)                      |
| Isolated test process/database cleanup | Pass                        | Runner exits normally after graceful database shutdown          |
| Browser console                        | No captured warnings/errors | Checked in the main and background verification tabs            |
| Mobile overflow                        | Pass on inspected screens   | 390 px viewport; document width 375 px on overview and dispatch |
| Docker Compose runtime                 | **Not tested**              | Docker executable absent on this machine                        |

The integration suite verifies the exact FEFO query, earliest expiry, all-or-nothing shortage rollback, actual 10 km/25 km geospatial searches, no-donor outcome, stale-expiry exclusion, simultaneous requests for the last unit and sufficient stock, same-key retries/concurrency/conflicts, fault-injected SQL audit rollback, fault-injected MongoDB outage with retry, deduplicated simulated alerts, revoked consent, read-only/redacted viewer access, authentication and CSRF, expired sessions, origin/payload rejection, receipt/quarantine/release, donor/hospital CRUD, real indexes, foreign-key/unique integrity, reports/exports/health.

The raw log includes a deliberate PostgreSQL `test fault` exception and `simulated Mongo outage`. Those are injected negative scenarios whose tests passed; they are not remaining runtime failures. These are correctness tests on small datasets, not load or availability benchmarks.

## Browser workflow observed

1. Admin demo login succeeded. The initial overview showed 68 available units, 56 active consenting donors, and 14 soon-expiring units.
2. Request #1: CMC Vellore, O−, two units. Allocation selected **BB-DEMO-0066** (10 Oct expiry) and **BB-DEMO-0067** (13 Oct expiry). O− availability became one. Both dispensing events appeared in the audit trail.
3. Request #2: CMC Vellore, O−, three units. Stock stayed at one, and seven matching nearby donors were returned within 10 km.
4. Simulating alerts for request #2 recorded seven masked-contact log entries. The interface explicitly stated that no SMS was sent.
5. Request #3: CMC Vellore, AB−, one unit. Available stock was zero. The search expanded to 25 km and returned seven donors at about **16.76 km**.
6. Received two AB+ units through the interface. The bag register increased from 70 to 72; AB+ availability became eight. Their receipt events appeared in audit history.
7. Visited inventory, donors, hospitals, request history, saved request #3 response, audit, reports, and alert simulations. Reports showed three total requests and two committed dispatched units.
8. Checked overview and dispatch at a 390 × 844 mobile viewport, captured evidence, and restored the default viewport.

The demo remains populated with these actions; no original input documents were modified. The API CRUD/permission scenarios use isolated fixtures, not the live demonstration database.

## Screenshots

| Module / outcome        | Capture                                                        |
| ----------------------- | -------------------------------------------------------------- |
| Overview                | [01-overview.jpg](screenshots/01-overview.jpg)                 |
| Successful dispatch     | [02-dispatch-success.jpg](screenshots/02-dispatch-success.jpg) |
| 10 km shortage fallback | [03-donor-fallback.jpg](screenshots/03-donor-fallback.jpg)     |
| Blood inventory         | [04-inventory.jpg](screenshots/04-inventory.jpg)               |
| Donor network           | [05-donors.jpg](screenshots/05-donors.jpg)                     |
| Hospitals               | [06-hospitals.jpg](screenshots/06-hospitals.jpg)               |
| Request history         | [07-requests.jpg](screenshots/07-requests.jpg)                 |
| Audit trail             | [08-audit.jpg](screenshots/08-audit.jpg)                       |
| Alert simulations       | [09-alerts.jpg](screenshots/09-alerts.jpg)                     |
| Expanded 25 km search   | [10-expanded-search.jpg](screenshots/10-expanded-search.jpg)   |
| Reports                 | [11-reports.jpg](screenshots/11-reports.jpg)                   |
| Mobile overview         | [12-mobile-overview.jpg](screenshots/12-mobile-overview.jpg)   |
| Mobile dispatch         | [13-mobile-dispatch.jpg](screenshots/13-mobile-dispatch.jpg)   |

## Remaining verification and scope limits

Docker container build/start and deployment on Linux/macOS have not been executed. External SMS is deliberately simulated. A donor match does not certify medical eligibility. No external map service is included because the specification permits a list. There is no evidence of production-scale performance, disaster recovery, clinical validation, or public hosting.
