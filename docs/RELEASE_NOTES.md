# Release notes - 21 October 2026

- Restored the database browser to its actual PostgreSQL tables, executed SQL, constraints and indexes, alongside native MongoDB donor documents and queries.
- Updated both process flowcharts and their editable Mermaid source to match the implemented two-database workflow.
- Replaced the presentation guide with an eight-section, eight-page script in navigation order. Each demonstration pairs the main site action with its database evidence.
- Made launchers portable, removed environment-specific paths from saved test output, removed generated scratch material and refreshed the delivery archives.
- Verified the production build, JavaScript syntax, 8 unit tests and 25 isolated real-database integration tests. Inspected all nine main pages and SQL/MongoDB browser operations; no browser warnings/errors were captured.
- Preserved existing persistent demonstration records. The test suite uses separate databases. Packaging excludes local databases, dependencies, repository history and temporary output.

## Demonstration coverage

| Main page or area                                                                  | Script section | Evidence                                                     |
| ---------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------ |
| Login, account, live connection, Overview, shortcuts, summaries and eight groups   | 01, 08         | Live counts, roles and authenticated access                  |
| Dispatch form, FEFO, transaction, replay                                           | 02             | Request ID, barcode, stock and dispensing audit              |
| Shortage, 10/25 km search, no matches, search failure explanation                  | 03             | Zero dispensing events, donor documents and geospatial index |
| Inventory receipt, filters, quarantine/release, expiry, CSV, invalid input         | 04             | Physical rows, same IDs and stock audit events               |
| Donor search/filter/create/edit, consent, availability, health fields              | 05             | MongoDB document and same _id after update                   |
| Hospital create/edit, active/inactive, request shortcut                            | 05             | SQL hospital row, retained identity and dispatch choices     |
| History, saved responses, matching retry, request CSV                              | 06             | Updated response without new stock allocation                |
| Audit trail, filters, actors, timestamps, CSV                                      | 06             | SQL audit relationships and unique dispensing index          |
| Reports, hospital grouping, outcome counts, seven-day trend, export                | 07             | SQL joins/aggregates and MongoDB donor count                 |
| Alert simulation, current consent check, masked contacts, deduplication            | 03, 07         | SQL alert_simulations and request/donor uniqueness           |
| Admin/Staff/Viewer restrictions, code, flowchart, persistence                      | 08             | Backend enforcement, schema and service code                 |
| All eight SQL tables, donor documents/indexes, fixed nearby query, refresh/polling | 01, 03, 08     | Actual executed reads and metadata; no write console         |

## Operational limits

Real message delivery is simulated. Medical eligibility requires staff review. Docker execution, public deployment, load testing and disaster recovery have not been verified. The local setup and demo accounts are for academic demonstration. No distributed transaction spans PostgreSQL and MongoDB.
