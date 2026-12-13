# HemoLink: show the database working with the site

**Live verified on 21 October 2026:** both services and databases are running. Request **9** committed one O-negative unit with one dispatch audit and barcode `BB-DEMO-0068`. Request **10** demonstrated shortage rollback: unchanged O-negative bag states, zero dispensing audits, and eight matching donors within 10 km. A synthetic donor was added and then changed to unavailable in MongoDB. Demonstration counts changed from 76 to 78 bags, 8 to 10 requests, 92 to 95 audit rows, and 65 to 66 donor documents. These are snapshots, not fixed startup values.

[Process flowcharts](../output/diagrams/) are available. Machine-readable live evidence is in [the demonstration record](../output/demo/HemoLink_Live_Database_Evidence.json).

## Start and arrange the two windows

In File Explorer, right-click `open-project-and-databases.ps1` and choose **Run with PowerShell**. Keep the project folder intact, including `node_modules` and `.local`.

The launcher waits for database health and then opens:

- Project site: http://127.0.0.1:8000 — choose **Admin demo**.
- Read-only database browser: http://127.0.0.1:8001.

Put the site in one window and the database browser in another. In the database browser enable **Auto-refresh every 5 seconds**. Data is fetched from the actual databases, rather than from a screenshot or a separate copy. The browser displays its executed read query and last successful refresh time. If startup fails, inspect `.qa/runtime/site-launcher-error.log` and `.qa/runtime/database-browser-launcher-error.log`. The launcher does not reset the existing data.

## Demonstration sequence (about 8 minutes)

| Step                      | Action in the site                                                                                                       | Show in the database browser                                                        | DBMS concept and expected evidence                                                                                                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Structure              | Open Blood inventory                                                                                                     | Select `blood_bags`; expand Columns, Indexes and SQL constraints                    | PostgreSQL table structure, primary key, unique barcode, checks, and indexes. Select `requests` and `audit_events` to show foreign keys.                                                                                                                                                                                   |
| 2. Insert                 | In Blood inventory, receive two units of an available group using valid collection/expiry dates                          | `blood_bags`, then `audit_events`                                                   | Two new bag records and two `received` audit records. Newest records appear first. Use newly received, unexpired units if old seed stock has expired.                                                                                                                                                                      |
| 3. Transaction            | Submit an emergency request for one unit of a group that currently has sufficient unexpired stock                        | Click **Show dispatch JOIN evidence**; then inspect `blood_bags` and `audit_events` | A dispatched request, allocated barcode, one dispensing audit row, and a bag with `status=dispatched` and `is_available=false`. Allocation chooses earliest expiry, rather than necessarily choosing a newly received bag.                                                                                                 |
| 4. Rollback and fallback  | Choose a group with N available units (N less than 100); request N+1 units                                               | JOIN evidence, `requests`, and the same group's `blood_bags`                        | Request is saved, but no units are partially dispatched. There are zero dispensing audit rows for this shortage request. Its saved response records rollback and donor matching, or an explicit no-donor/unavailable result. An independent expiry job may change expired stock; do not mistake that for partial dispatch. |
| 5. MongoDB document write | In Donor network add an obviously synthetic demonstration donor with valid coordinates, availability and contact consent | Select `donors`                                                                     | A new MongoDB document appears, with `_id`, blood group, GeoJSON location, nested health flags and timestamps. MongoDB documents are not SQL rows.                                                                                                                                                                         |
| 6. MongoDB update         | Edit that donor's availability or consent                                                                                | Refresh `donors`                                                                    | The existing document changes. Its `_id` stays the same. A donor marked unavailable or without consent is excluded from matching.                                                                                                                                                                                          |
| 7. Geospatial index       | Explain the donor matches shown after a shortage request                                                                 | Expand donor Indexes; click **Run MongoDB nearby donor query**                      | `2dsphere` index plus `$near`, `$geometry`, `$maxDistance`. The browser's fixed example is O-negative within 10 km of `[79.1333,12.9249]`; it may return zero. Actual site matching uses the selected hospital and requested blood group, and expands to 25 km only when the 10 km query is empty.                         |
| 8. Reports and joins      | Open Reports and Audit trail                                                                                             | JOIN evidence and `audit_events`                                                    | Relationships between requests, hospitals, physical units and audit records. The JOIN view groups each request and counts dispensing audit rows.                                                                                                                                                                           |

## Queries to open during the review

- `database/review-demo.sql`: read-only PostgreSQL queries for stock, FEFO candidates, joins, constraints and indexes.
- `database/review-demo.mongodb.js`: MongoDB counts, grouping, document inspection and geospatial queries for mongosh.
- `server/dispatch.mjs`: the actual application's `BEGIN`, `FOR UPDATE`, stock update, audit insert, `COMMIT` and `ROLLBACK`.
- `server/matching.mjs`: actual 10 km / 25 km MongoDB matching logic.
- `server/models.mjs`: donor schema, field validation and index definitions.

The standalone SQL file is intentionally read-only: it does not dispatch blood or reproduce the write transaction. Use the website to execute the business workflow, then use the browser or query files to inspect the result.

## Explain the database split

| Store      | Connection                                                                                                       | Data                                                                                | Persistent files  |
| ---------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------- |
| PostgreSQL | Host `127.0.0.1`, port `55432`, database `postgres`, user `bloodbank`, local demo password `local_demo_password` | Hospitals, blood bags, requests, audit events, simulated alerts, users and sessions | `.local/postgres` |
| MongoDB    | `mongodb://127.0.0.1:57017/bloodbank`                                                                            | Collection `donors`                                                                 | `.local/mongo`    |

These are local demonstration connections. Do not open the database storage files in Word or a text editor; inspect them through a database client or the database browser.

## Accurate statements for the viva

“The website issues parameterized SQL queries through the backend. PostgreSQL enforces relational constraints and performs atomic inventory allocation. A shortage rolls back allocation before the backend queries MongoDB for nearby consenting donors. There is no distributed transaction across PostgreSQL and MongoDB.”

“FEFO means first-expiry-first-out. PostgreSQL row locks and advisory locks coordinate concurrent allocation, while a unique partial index prevents duplicate dispensing audit records for a bag.”

“The viewer is a separate read-only teaching utility. Site actions write through the original application. Its SQL connection uses `default_transaction_read_only=on`; it offers no arbitrary query execution or editing endpoint. Password hashes and session secrets are excluded from displayed records.”

Do not claim stored procedures, database triggers, SQL views, actual SMS/WhatsApp delivery, clinical certification, or verified Docker deployment. Those are not implemented or verified. The teaching browser and launcher were runtime-verified on 21 October 2026 after the earlier automatic-approval timeouts were resolved. All eight SQL table views, MongoDB document/index inspection, nearby lookup, JOIN evidence and calendar-date display passed. The seven standalone SQL SELECT examples and MongoDB grouping/index inspection also executed successfully. The established 33-test suite was last fully rechecked on 17 October; the 21 October live demonstration is separate verification evidence.
