# HemoLink — Blood Bank & Emergency Donor Network

**A full-stack academic database management system for traceable blood inventory, emergency hospital dispatch, and location-aware donor coordination.**

**[Live demo →](https://hemolink-iu68.onrender.com)** Use the one-click Admin, Staff or Viewer demo login. It runs on a free tier, so the first load after a quiet spell can take up to a minute. All records are synthetic.

HemoLink brings physical blood-bank operations and donor discovery into one coordinated workflow. Its primary goal is to maintain an accurate, auditable register of individual blood units while giving hospitals a structured response when the required stock is unavailable. The project includes **two complementary web interfaces**: an operational application for authorized users and a **read-only database exploration interface** that exposes the underlying PostgreSQL and MongoDB records for learning, demonstration, and verification.

> **Project status:** The core application was implemented and locally verified with real PostgreSQL and MongoDB processes. The documented verification run on **17 October 2026** passed **33 automated tests (8 unit and 25 integration tests)**. This is an academic prototype using synthetic demonstration records, not a clinically certified blood-transfusion service; the public demo is for evaluation only. Donor alerts are simulations; no messages are sent to donors.

![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)
![Tests](https://img.shields.io/badge/tests-33%20passing-brightgreen)

<p align="center">
  <img src="docs/screenshots/01-overview.jpg" width="49%" alt="Overview dashboard">
  <img src="docs/screenshots/03-donor-fallback.jpg" width="49%" alt="Shortage → nearby donor matching">
</p>

**Highlights**

- 🩸 **FEFO allocation** (first expiry, first out) with PostgreSQL transactions, advisory locks and `SELECT … FOR UPDATE`, so a bag can never be dispensed twice.
- ↩️ **All-or-nothing dispatch.** A shortage rolls back fully, then falls back to a **MongoDB `$near` geospatial search** for consenting exact-group donors (10 km, widening to 25 km).
- 🔁 **Idempotent requests** through retry keys, so resubmitting never deducts stock again.
- 🔐 Session auth, role-based access (Admin / Staff / Viewer), CSRF and origin checks, Zod validation, and masked donor contacts.
- ⚡ Live UI updates through Server-Sent Events, CSV exports, an audit trail and a **second read-only "database browser" site** for inspecting SQL tables, constraints, joins and Mongo documents.

**Quick start:** Node.js 22+ and pnpm. Run `pnpm install`, then `pnpm dev`. See [section 12](#12-implementation-structure-and-execution-model) for database configuration.

**Deploy:** `render.yaml` deploys the Docker image to Render with free-tier databases from Neon (PostgreSQL, use the _direct_ connection string) and MongoDB Atlas. Set `DATABASE_URL`, `MONGODB_URI` and `APP_ORIGIN` (the public URL); the blueprint enables secure cookies, proxy-aware rate limiting and demo seeding.

<details>
<summary><b>📸 More screenshots</b></summary>

|                                                             |                                                             |
| ----------------------------------------------------------- | ----------------------------------------------------------- |
| ![Dispatch](docs/screenshots/02-dispatch-success.jpg)       | ![Inventory](docs/screenshots/04-inventory.jpg)             |
| ![Donors](docs/screenshots/05-donors.jpg)                   | ![Requests](docs/screenshots/07-requests.jpg)               |
| ![Audit](docs/screenshots/08-audit.jpg)                     | ![Reports](docs/screenshots/11-reports.jpg)                 |
| ![Mobile overview](docs/screenshots/12-mobile-overview.jpg) | ![Mobile dispatch](docs/screenshots/13-mobile-dispatch.jpg) |

</details>

---

## Contents

1. [Background and problem statement](#1-background-and-problem-statement)
2. [Project objectives and proposed solution](#2-project-objectives-and-proposed-solution)
3. [System overview and technology stack](#3-system-overview-and-technology-stack)
4. [End-to-end working principle](#4-end-to-end-working-principle)
5. [Application website: features and modules](#5-application-website-features-and-modules)
6. [Database browser: second website](#6-database-browser-second-website)
7. [Database architecture and data models](#7-database-architecture-and-data-models)
8. [Algorithms, transactions and consistency safeguards](#8-algorithms-transactions-and-consistency-safeguards)
9. [Representative scenarios and expected outcomes](#9-representative-scenarios-and-expected-outcomes)
10. [Authentication, authorization and privacy](#10-authentication-authorization-and-privacy)
11. [Real-time updates, validation, reports and exports](#11-real-time-updates-validation-reports-and-exports)
12. [Implementation structure and execution model](#12-implementation-structure-and-execution-model)
13. [Testing and verification](#13-testing-and-verification)
14. [Distinctive design decisions and learning outcomes](#14-distinctive-design-decisions-and-learning-outcomes)
15. [Scope, limitations and potential enhancements](#15-scope-limitations-and-potential-enhancements)
16. [Conclusion](#16-conclusion)

---

## 1. Background and problem statement

Emergency blood coordination involves two related but different tasks: **dispensing an existing physical blood unit** and **locating a person who may be contacted to donate**. Treating these as the same kind of availability can lead to inaccurate decisions. A registered donor is not a unit in inventory, and a visible stock count alone cannot establish whether a specific bag is still usable or has already been assigned.

A practical blood-bank information system must address several difficulties:

- **Unit-level stock accuracy:** Every blood bag has a unique identity, collection date, expiration date, group and operational status.
- **Expiry-aware allocation:** Older usable units should generally be considered before later-expiring units to reduce avoidable wastage.
- **Concurrent requests:** Two staff members may request the same limited stock simultaneously; the system must not dispense one bag twice.
- **Atomic operations:** An interrupted allocation must not leave stock changed without its corresponding request and audit record.
- **Shortage response:** When physical supply is insufficient, personnel need a way to find nearby, contactable potential donors without silently allocating a partial quantity.
- **Accountability:** Receiving, quarantine, release, expiry and dispatch must remain traceable even after the inventory status changes.
- **Appropriate access:** Staff need editing functions, while inspection-only users should not see unnecessary sensitive donor information.

**Problem statement:** Design and implement a database-backed application that maintains a consistent, auditable inventory of physical blood bags, processes hospital demands safely, and provides an alternative location-based donor-discovery workflow when an exact-group request cannot be fulfilled from stock.

## 2. Project objectives and proposed solution

HemoLink has six operational objectives:

1. Track every physical blood bag from receipt to its final status rather than relying on aggregate counts alone.
2. Allocate complete hospital requests using **First Expiry, First Out (FEFO)** with database-level concurrency protection.
3. Preserve inventory during shortages and search **available, consenting, exact-group donors** within a hospital-centered geographic radius.
4. Maintain structured hospital, request, user, alert-simulation and audit records alongside flexible donor profiles.
5. Offer practical tools for inventory maintenance, donor and hospital administration, history review, reporting and CSV exports.
6. Make operations independently inspectable through a second, read-only database browser.

The solution deliberately divides responsibilities between a **transactional relational store** (PostgreSQL) and a **document/geospatial store** (MongoDB). The two stores participate in the overall workflow but **do not form a single distributed transaction**. A shortage first rolls back PostgreSQL allocation work; donor discovery then occurs against MongoDB, with its result recorded as a request outcome.

## 3. System overview and technology stack

### Architecture at a glance

```text
                             AUTHORIZED USERS
                        Admin | Staff | Viewer
                                  |
                     MAIN WEBSITE — REACT UI
             Dashboard · Dispatch · Inventory · Donors
              Hospitals · History · Audit · Reports
                                  |
                          EXPRESS.JS API
          Session authentication · Role/CSRF/origin checks
                 Request validation · Business services
                         /                 \
                        /                   \
                POSTGRESQL                 MONGODB
       Physical bags · hospitals        Donor documents
       Requests · audit events          Nested health-review data
       Alert logs · users/sessions      GeoJSON + 2dsphere index
                        \                   /
                         \                 /
                  SAVED RESPONSE / RESULT
                        + LIVE UI UPDATES
                                  |
                      READ-ONLY DATABASE SITE
             SQL tables/joins/constraints · Mongo documents
                     Independent record refresh
```

| Layer                     | Technology / mechanism                                                | Role in HemoLink                                                                                                   |
| ------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Operational frontend      | **React**, **Tailwind CSS** and custom styling                        | Responsive forms, cards, tables, filters, confirmation dialogs and role-dependent controls                         |
| Backend/API               | **Node.js**, **Express.js**                                           | Routes, session handling, business logic, data validation, permission checks and service orchestration             |
| Relational database       | **PostgreSQL**                                                        | Atomic blood-bag updates, hospitals, saved requests, audit trail, simulated alert logs and authentication metadata |
| Document database         | **MongoDB**, **Mongoose**                                             | Donor profiles, nested information, availability/consent flags, geographic data and searches                       |
| Geographic search         | **GeoJSON Point**, **2dsphere index**, MongoDB `$near`                | Search by distance from the requesting hospital                                                                    |
| Request validation        | **Zod**, Mongoose validation and SQL constraints                      | Reject invalid incoming values and protect persisted records                                                       |
| Concurrency safety        | PostgreSQL transactions, advisory locks and `FOR UPDATE`              | Avoid competing allocations and partial writes                                                                     |
| Live operational updates  | **Server-Sent Events (SSE)**                                          | Notify the main website to fetch current records after changes                                                     |
| Independent DB inspection | Read-only browser with optional polling                               | View underlying data, index definitions, constraints and dispatch JOIN evidence                                    |
| Development/testing       | **pnpm**, native database processes, automated unit/integration tests | Repeatable local builds and real-database validation                                                               |
| Optional packaging        | **Dockerfile** and **Docker Compose** definitions                     | The Dockerfile builds and runs the public demo on Render; Docker Compose was not verified                          |

Eight ABO/Rh blood groups are represented: **A+, A−, B+, B−, AB+, AB−, O+ and O−**. Operational matching is **exact-group matching**; the application does not infer substitute transfusion compatibility.

## 4. End-to-end working principle

### 4.1 System initialization and user sign-in

The backend connects to PostgreSQL and MongoDB, initializes the required schema/indexes and seeds only empty demonstration stores. The user signs in through an account-backed session. Every subsequent operation passes through checks for session validity, role permissions, browser origin, CSRF protection and typed payload validation. Invalid or unauthorized requests are rejected before business data is changed.

### 4.2 Inventory and emergency-request lifecycle

A hospital selects an exact blood group, quantity, priority and optional coordination note. HemoLink verifies that the hospital is active, processes stale expiry records, and saves a request identity with a **unique retry key**. The dispatch service then follows a two-path decision:

**Path A — Enough eligible stock**

1. Acquire request-level and blood-group coordination locks.
2. Begin a PostgreSQL transaction and select usable bags by earliest expiry using **FEFO**.
3. Lock the selected rows with `FOR UPDATE` and confirm that the entire requested quantity is available.
4. Mark each selected bag as **dispatched** and unavailable.
5. Insert dispensing audit events and save the request's response.
6. Commit the bag updates, audit events and saved outcome **together**.
7. Return the selected barcodes and expiries and refresh the interface.

**Path B — Insufficient stock**

1. Roll back the attempted allocation so that **no partial dispatch** remains.
2. Search MongoDB for donor profiles of the exact requested group with availability and contact consent enabled.
3. Begin with a **10 km** search around the hospital coordinates.
4. Expand to **25 km only if the 10 km query finds zero donors**.
5. Save a shortage response: **awaiting_donors** when matches exist, or **no_donors** when both radii yield none.
6. If donor matching itself fails, preserve stock, save **matching_unavailable**, and allow matching to be retried from history.

A donor result is a **contact-coordination lead**, not a reservation, physical blood unit, confirmed donation, transfusion-compatibility judgment or clinical eligibility approval. Donor discovery does not add a bag to inventory.

### 4.3 Request replay and later recovery

The saved request is associated with an idempotency/retry key. Repeating the unchanged request with the same key returns its existing response and **does not deduct stock again**. Editing the request form creates a new key. For shortage outcomes, authorized users can separately **retry donor matching**; this refreshes donor discovery without restarting physical allocation or changing the original request ID.

### 4.4 Updates and traceability

Committed operations publish update notifications to the main interface, which refetches relevant records. Request responses, bag statuses and audit events persist in their respective database tables. The second website can independently display those records, allowing before-and-after reconciliation.

## 5. Application website: features and modules

The operational website provides **nine major modules**, a login page and shared role-aware navigation. The UI includes toasts, validation feedback, dialogs, summary cards and responsive layouts.

### 5.1 Overview dashboard

The dashboard provides an at-a-glance view of the network:

- **Available Units:** physical, non-expired bags currently marked available.
- **Active Donors:** donor profiles with both availability and contact consent enabled.
- **Open Requests:** requests awaiting resolution or donor coordination, including pending/matching-unavailable outcomes.
- **Expiring Soon:** available units with expiry within the next seven days.
- **Blood-group inventory cards:** availability for all eight groups, with **No Stock** (0), **Low Stock** (1–3) and **In Stock** (4+) labels.
- **Recent requests:** latest five request records with hospital, group, quantity, date and outcome.
- **Navigation shortcuts:** open emergency dispatch, physical inventory and full request history.
- **Connection indicator:** reports the active SSE update connection; it is not, by itself, proof that every database connection is healthy.

### 5.2 Emergency dispatch

This central module contains:

| Field or control     | Function                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| Requesting hospital  | Active hospital; its stored coordinates define the donor-search center                                     |
| Blood group          | One exact ABO/Rh group                                                                                     |
| Quantity             | Whole number from **1 to 100** units                                                                       |
| Priority             | **Emergency**, **Urgent**, or **Routine** — recorded as a label, not used as an automatic scheduling queue |
| Coordination note    | Optional operational note, up to **500 characters**; patient identifiers should not be included            |
| Availability strip   | Current available units and next available expiry for the selected group                                   |
| Network inventory    | Context about physical stock across groups                                                                 |
| Request and allocate | Submits the transactional allocation workflow                                                              |
| Result panel         | Displays successful bag allocation or shortage/donor-search results                                        |

A successful response includes **request identity, selected barcodes and expiry dates**. A shortage response includes **available-versus-requested quantities, rollback status, matching donors, distances, search radius and contact details** according to the viewer's permissions. The same result can be reopened from Request History.

Supported request outcomes include **dispatched**, **awaiting_donors**, **no_donors**, **matching_unavailable** and **pending**. A temporary matching failure is different from an empty donor search.

### 5.3 Blood inventory

This is a **physical bag register**, not just a stock-counter page. Each record identifies an individual unit by unique barcode and includes its group, collection date, expiry date, status and action history.

Features include:

- **Receive units:** create one uniquely barcoded record **per unit** for a specified group, quantity, collection date and expiry date. Each receipt writes a corresponding audit event in the same transaction.
- **Blood-group and status filters:** inspect specific groups or available, quarantined, dispatched and expired units.
- **Quarantine:** mark an available unit as withheld from allocation without deleting its record.
- **Release:** return a quarantined, still-valid unit to available stock after staff action.
- **Expiry processing:** automatically exclude previously expired stock; an administrator can also trigger a manual check.
- **Export CSV:** export the full bag ledger, rather than only the rows currently filtered on screen.

| Status        | Eligible for dispatch?                       | Typical next action           |
| ------------- | -------------------------------------------- | ----------------------------- |
| `available`   | Yes, while still within its valid expiry day | Quarantine or allocate        |
| `quarantined` | No                                           | Release only while unexpired  |
| `dispatched`  | No                                           | Retain as historical evidence |
| `expired`     | No                                           | Retain as historical evidence |

Date calculations use **Asia/Kolkata**. A bag labeled with today's expiry remains eligible through the end of that calendar day; older available units are marked expired. Background expiry processing runs on an approximately **one-minute** schedule by default and is also considered during relevant stock operations. The system uses the **recorded label expiry**, not an assumed universal shelf life. The register displays up to **1,000** rows.

### 5.4 Donor network

The donor directory includes:

- Search by donor name and filter by blood group.
- Donor cards showing name, group, location, coordinates, phone and availability state.
- **Register donor** and **View/edit** controls for authorized operators.
- Fields for **name, blood group, phone, city, longitude, latitude, availability and consent**.
- Optional **last donation**, **hemoglobin level**, **medications** and **staff review notes**.
- Preservation of donor identity on updates; records need not be deleted to exclude someone from matching.
- Viewer-safe records with masked phone numbers and omitted health-review fields.

For geographic correctness, MongoDB stores a Point's coordinate pair in **[longitude, latitude]** order. A donor appearing in the directory does not automatically qualify for matching: both **available** and **consent_to_contact** must be true. A green availability label is **not medical clearance**. The directory loads up to **500** profiles by name; the location-based response is capped at **100** matches, ordered by proximity.

### 5.5 Hospitals

Administrators can create and maintain hospital records containing **name, address, contact details, latitude/longitude and active status**. The system supports editing existing records and changing a hospital between **Active** and **Inactive**. Inactive hospitals are excluded from new dispatch selections, while their existing request history remains intact. One hospital can be associated with many requests. A **Request Blood** shortcut opens the dispatch module; the operator should still verify the hospital selection in the form.

### 5.6 Request history

The history module preserves successful allocations and non-success outcomes. It supports status filtering, **View Response**, inspection of saved bag barcodes or donor results, and **CSV export** of the request ledger.

For **awaiting_donors**, **no_donors** and **matching_unavailable** records, permitted users can **Retry Donor Matching**. This reruns current MongoDB matching based on the saved request, does not attempt physical allocation again and does not create an additional dispensing event. Saved results may represent a historical snapshot; a donor's current consent or availability may have changed since the original search.

### 5.7 Audit trail

The audit module records the physical lifecycle of blood units with events such as **received, quarantined, released, dispatched and expired**. Entries expose relevant timestamps (presented in IST), blood-bag barcode, blood group, event type, associated hospital/request where applicable and acting user. Filters and CSV exports support review.

A bag may have several valid lifetime events but **at most one dispensing event**, enforced by a PostgreSQL constraint/index. Receiving or expiring a bag does not necessarily involve a receiving hospital. The main audit page displays the most recent **500** events.

### 5.8 Reports / Network Insights

The reporting module summarizes:

- Total **dispatched physical units**.
- Total **requests**.
- Number of **partner hospitals**.
- Current **donor network** size/eligible donor count, as appropriate to the displayed summary.
- **Hospital activity:** grouped requests and associated dispatch activity by hospital.
- **Request outcomes:** counts by saved request status.
- **Requests over the past seven days:** a recent-activity trend.
- **CSV export** of request records.

PostgreSQL aggregation, JOIN and grouping operations provide request/hospital analysis, while MongoDB supplies current donor information. The seven-day chart is not the same time scope as all-time summary cards. The interface does not provide an interactive arbitrary date-range filter.

### 5.9 Alert simulations

For shortage requests with matching donor leads, authorized users can choose **Simulate Donor Alerts**. Before logging contact intent, the system **rechecks the current MongoDB donor record**, including availability and consent. PostgreSQL records an alert identifier, donor/request/hospital association, masked contact and status. A unique request/donor relationship prevents repeated simulation records for the same pair.

**No real SMS, WhatsApp or email is sent.** This feature demonstrates audit-friendly outreach coordination without integrating a third-party messaging provider.

## 6. Database browser: second website

HemoLink includes a separate **read-only database browser** intended for DBMS evaluation and evidence-based demonstration. It is not another donor-facing portal or an administrative editing console. Its purpose is to make the actual data model and operational effects visible alongside the main application.

### PostgreSQL exploration

The browser displays the eight PostgreSQL tables, record counts, column metadata, indexes and constraints. Users can inspect the bag selected for a request, see its final `dispatched` status, and compare it against matching dispensing audits.

The **Dispatch JOIN Evidence** view joins the request, hospital, bag and audit-related records so reviewers can check whether a successful request has corresponding dispensing events — or verify that a shortage has **zero** such events. It also demonstrates SQL concepts such as **JOIN, LEFT JOIN, GROUP BY**, foreign keys and aggregations.

### MongoDB exploration

The browser presents donor documents with nested fields, GeoJSON coordinates and index definitions, including the **`location_2dsphere`** geographic index. It includes a **fixed illustrative O− donor proximity query near Vellore within 10 km**. This query is a demonstration example; it does **not** dynamically follow whichever hospital or blood group is selected on the operational site.

### Browser controls and boundaries

- Read-only table/document views; **no edit/delete controls**.
- Expandable **table columns/document fields**, **indexes** and **SQL constraints/donor validation** panels.
- Display of the executed read query for inspection.
- **Refresh records**, **Refresh database list** and optional **five-second auto-refresh**.
- Standard table reads display at most **200** rows; the illustrative nearby query has a **100-match** limit.
- No arbitrary SQL/query execution console is provided.
- Sensitive authentication secrets are excluded from the browser's exposed projections (for example, password hashes and raw session tokens).

The second website has an independent local teaching purpose and does not inherit the operational site's Viewer masking rules. Both websites should be treated as academic tools containing only synthetic data.

## 7. Database architecture and data models

### Why two database systems?

**PostgreSQL** fits inventory and hospital transactions because individual bags require strict statuses, uniqueness, referential consistency and atomic updates. **MongoDB** fits donor profiles because contact/location/health-review data are naturally document shaped, can contain nested optional fields and benefit from geospatial indexing.

### PostgreSQL tables

| Table               | Stored information                                                        | Notable relationships / role                        |
| ------------------- | ------------------------------------------------------------------------- | --------------------------------------------------- |
| `hospitals`         | Hospital identity, address, contact, coordinates and active state         | One hospital may have many requests                 |
| `blood_bags`        | Unique barcode, group, dates, status, availability                        | Physical-unit source of truth                       |
| `requests`          | Hospital, group, quantity, priority, retry key, status and saved response | Request outcomes and idempotent replay              |
| `audit_events`      | Bag lifecycle event, timestamps, actor, request/hospital association      | Traceability and prevention of duplicate dispensing |
| `alert_simulations` | Request/donor pair, masked number, status and date                        | Simulated outreach logging and deduplication        |
| `app_users`         | Application identities, roles and secured password information            | Authentication and authorization                    |
| `sessions`          | User sessions and expirations                                             | Server-side session tracking                        |
| `schema_migrations` | Applied schema/version history                                            | Repeatable database initialization                  |

The schema uses **primary and foreign keys, CHECK constraints, unique barcodes, composite references and partial/unique indexes** where appropriate. The `one_dispatch_per_bag` rule prevents more than one dispatch audit for a given physical unit. There is **no cross-database foreign key** linking PostgreSQL alert records to MongoDB donor documents; the application handles donor rechecks and records the relevant identifiers.

### MongoDB donor documents

A donor document contains a document identifier, basic identity/contact attributes, **blood group**, **availability**, **contact consent**, a GeoJSON `location`, and optional nested `health_flags` or staff-review values. The system uses **Mongoose model validation** and a native **2dsphere index** for location queries. The documented implementation does **not** install a separate MongoDB collection-level validator.

### Persistence and time model

The development setup retains its PostgreSQL and MongoDB data between ordinary restarts. The seed process populates **empty** stores rather than resetting a previously used demonstration database. Dates and expiry decisions are grounded in the configured **Asia/Kolkata** timezone.

## 8. Algorithms, transactions and consistency safeguards

### FEFO allocation

The FEFO policy orders available exact-group bags by **earliest expiry date**. The allocation query uses a deterministic ordering and PostgreSQL row locks; only eligible, unexpired bags can be dispatched. Unlike a simple decrement of a blood-group total, each selected barcode is persisted and audited.

### All-or-nothing allocation

A hospital's requested quantity is fulfilled only when **all units** are available. A five-unit request with only two available units is a shortage; those two units are **not** partly dispatched by this workflow. This makes a shortage result distinct from a successful partial shipment.

### Concurrency control

The dispatch service combines **a per-request session advisory lock**, **a blood-group transaction advisory lock**, **`SELECT … FOR UPDATE` row locking**, and an **eight-second lock timeout** in its documented implementation. Session-level coordination enables safe replay handling, while transaction locking prevents competing requests for the same physical stock. The group lock releases at commit/rollback; session-request coordination is released through the processing cleanup path.

### Atomic audit and request recording

Within a successful PostgreSQL allocation, bag updates, dispensing audits and saved response changes **commit together**. An error before commit triggers rollback. Separate integration tests are needed to prove concurrency guarantees; clicking a button twice demonstrates idempotency rather than simultaneous requests.

### Geospatial donor fallback

The shortage branch queries donors with **exact blood group**, `available=true`, **consent**, and hospital-centered distance. A **10 km** radius is tried first. If it finds at least one donor, HemoLink returns those matches without broadening the search. If it finds **zero**, the search expands to **25 km**. Results are ranked by proximity and capped at **100** matches. A database-search error is recorded separately so the original stock remains intact.

### Idempotency and recovery

The **same retry key plus unchanged request** returns the saved outcome without additional stock deduction. Request-history donor retries are **discovery-only**; they can refresh an old shortage using newly registered donors or exclude donors who are now unavailable. Simulated alerts also enforce request/donor deduplication after checking current contact permission.

## 9. Representative scenarios and expected outcomes

These are illustrative scenarios from the supplied project guides. **Seed counts and visible results can change as the application is used**, so they are not immutable expectations.

| Scenario                 | Action                                                              | Expected behavior                                                           | Database evidence                                                                        |
| ------------------------ | ------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Sufficient stock         | Hospital requests a quantity that exists for an exact group         | Earliest-expiring eligible bags are dispatched as one successful allocation | Request becomes `dispatched`; selected bag statuses change; one dispensing event per bag |
| Duplicate submission     | Resubmit the unchanged request with the same retry key              | Original result is returned; no second deduction                            | Same request ID and selected barcodes; event count unchanged                             |
| Shortage                 | Request more units than are available                               | Roll back allocation and search donors                                      | No bags newly dispatched; zero dispensing events for the shortage request                |
| Nearby donor discovery   | Available and consenting exact-group donor is close to the hospital | A donor lead appears within the 10 km search                                | MongoDB proximity query and saved `awaiting_donors` outcome                              |
| Expanded donor discovery | No matching donor is within 10 km, but some are within 25 km        | Radius expands once and returns more distant matches                        | Saved 25 km result and matching donor documents                                          |
| No donor match           | No qualified contactable donor exists within 25 km                  | Save `no_donors` without stock deduction                                    | Request outcome retained in PostgreSQL; no dispensing audits                             |
| Matching service failure | Donor search fails after shortage rollback                          | Save `matching_unavailable`; permit a later discovery retry                 | Inventory remains unchanged                                                              |
| Receipt                  | Receive one valid bag                                               | New barcode and receipt audit are created                                   | New `blood_bags` row and `received` audit event                                          |
| Quarantine/release       | Hold and then release an unexpired bag                              | Availability toggles without changing bag identity                          | Same bag ID, status changes and corresponding audit events                               |
| Validation               | Submit a future collection date                                     | Reject invalid receipt                                                      | No new physical unit committed                                                           |
| Updated donor            | Toggle availability or consent                                      | Donor is included/excluded from fresh matches accordingly                   | Same MongoDB document ID; changed flags                                                  |
| Simulated alerts         | Record outreach twice for the same request/donor                    | Log once; do not send a message                                             | Single deduplicated simulation record                                                    |

**Documented sample values:** A fresh seeded dataset originally contained **70 physical bags** (68 available, one expired, one quarantined), **four hospitals**, and **64 synthetic donor profiles**, of which **56** were initially available and consenting. In an original example, a two-unit O− request selected the two earliest-expiring bags from three available units, leaving one. A subsequent shortage request preserved that remaining unit. A separate saved AB− example at CMC Vellore found seven profiles approximately **16.76 km** away after expanding the radius to 25 km. These figures describe known sample states, not guaranteed results after later demonstrations.

## 10. Authentication, authorization and privacy

HemoLink includes three seeded **demonstration roles**:

| Role       | Typical permissions                                                                                                                |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Admin**  | All application modules, including hospital maintenance and manual expiry processing                                               |
| **Staff**  | Operational dispatch, inventory updates, donor management, history and simulated alerts; excludes administrator-only actions       |
| **Viewer** | Read-only inspection; cannot allocate, receive stock or edit donor records; phone numbers masked and health-review details omitted |

Controls are enforced **server-side**, not merely by hiding buttons. The security implementation includes:

- **Salted scrypt password hashing** and **hashed session tokens**.
- Session-based authentication and session expiry.
- Role-based authorization and origin/CSRF checks for changes.
- Input schema validation, model validation, and PostgreSQL constraints.
- Parameterized SQL to reduce injection risk.
- Request rate limiting.
- Restricted projections for donor-sensitive fields and authentication metadata.

Demonstration credentials and synthetic records exist for academic testing; they are **not production account-management or privacy-compliance infrastructure**. No real patient identifiers should be entered in notes or test data.

## 11. Real-time updates, validation, reports and exports

### User-interface behavior

The main React interface uses **SSE** as an event channel for prompting data refresh. The read-only database browser **polls** on its own interval and may require manual refresh before comparing records. These are intentionally different synchronization mechanisms.

### Validation layers

Relevant operations validate required fields, valid blood groups, quantity bounds, dates, coordinates, active-hospital references, role permissions and donor payloads. Browser validation can intercept some bad inputs, while server-side checks protect persisted records when a request reaches the backend.

### Data exports

**Inventory**, **Request History**, **Audit Trail**, and **Reports** expose CSV export actions. The export dataset can be broader than the currently filtered or page-limited records. In particular, Reports exports underlying request records, **not an image of the charts**.

### Operational interpretation

A displayed historical response is a saved snapshot. A current bag status, donor consent or hospital record can be newer than that snapshot. For accurate review, compare the current database records with the saved request response and note whether an operation represents an original allocation or a later donor-matching retry.

## 12. Implementation structure and execution model

The project is organized around a React frontend, Express business services, relational schema, MongoDB models, seeding/launcher scripts, tests and review documentation.

| Location                          | Responsibility                                                                         |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| `src/` and `public/`              | React screens, API calls, navigation, components, assets and styling                   |
| `src/api.js`                      | Frontend-to-backend API requests                                                       |
| `server/`                         | Express routes, session/role checks, validation, inventory, donor and request services |
| `server/dispatch.mjs`             | Core allocation transaction, locking, FEFO, audit, rollback and saved response logic   |
| `server/matching.mjs`             | Donor proximity matching and filtering                                                 |
| `server/models.mjs`               | MongoDB donor model definitions                                                        |
| `database/schema.sql`             | Relational tables, keys, indexes and integrity constraints                             |
| `database/review-demo.sql`        | Explanatory SQL examples for DBMS review                                               |
| `database/review-demo.mongodb.js` | Illustrative MongoDB query examples                                                    |
| `scripts/`                        | Seed logic, migration/startup utilities, isolated test tools and packaging support     |
| `tests/`                          | Unit and integration tests                                                             |
| `docs/`                           | Architecture notes, API documentation, guides and verification evidence                |
| `Dockerfile` and `compose.yaml`   | Optional container deployment definitions                                              |
| `pnpm-lock.yaml`                  | Locked dependency resolution                                                           |

### Execution and persistence

The **native development path** starts real PostgreSQL and MongoDB processes, initializes schema and indexes, seeds empty stores and serves the built React interface through Express. A rebuild is necessary after changes to React or CSS when using the production-style built interface. A separate Vite development process is available for frontend hot reloading.

An **existing-database path** can instead use configured connection values and separate initialization, seeding and application startup commands. The native development launcher intentionally uses its own portable local databases rather than production-style environment connections. Persistent database files survive normal application restarts.

For package management and validation, the documented development environment uses **Node.js 22+** and **pnpm 11.25.0**. Typical project commands include:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm dev
pnpm check
pnpm format:check
pnpm test
pnpm test:integration
```

When targeting existing provisioned database servers, the corresponding initialization/startup commands are `pnpm db:init`, `pnpm db:seed` and `pnpm start`, with connection details supplied through environment configuration. Relevant settings include **`DATABASE_URL`, `MONGODB_URI`, `PORT`, `HOST`, `APP_ORIGIN`, `COOKIE_SECURE`, `TRUST_PROXY`, `EXPIRY_INTERVAL_MS` and `DEMO_SEED`**. The documented external versions are **PostgreSQL 18** and **MongoDB 7.0**.

The **Dockerfile** is used in production: `render.yaml` builds it and runs the public demo on Render against Neon PostgreSQL and MongoDB Atlas. Docker Compose definitions provide application and database services, persistent volumes, health checks and dependencies, but **Compose execution was not verified**. Optional source packaging excludes dependencies, transient build output and local persistent databases while retaining the source, schema, tests and documentation.

## 13. Testing and verification

A documented local verification run on **17 October 2026** completed **8 unit tests and 25 integration tests — 33 passing tests in total**. Integration testing used **real isolated PostgreSQL and MongoDB processes**, with dedicated test data rather than truncating the active demonstration stores.

The test coverage includes:

- Correct FEFO ordering and exact-group eligibility.
- Commit/rollback and preservation of stock after shortages.
- **Concurrent requests for the last available unit**.
- Idempotent request replay without double deduction.
- Injected database-failure handling and recovery behavior.
- Real MongoDB `$near` queries and functioning **2dsphere** indexing.
- Donor availability, consent, profile changes and matching.
- Authentication, roles, CSRF and permission checks.
- CRUD functionality, audit integrity and CSV exports.

The project also documents a later **21 October 2026** live review of both interfaces and core database evidence, including a successful dispatch, shortage rollback and donor update. The documented successful tests support the local academic implementation; they do not certify clinical operation, public deployment or performance at production scale.

## 14. Distinctive design decisions and learning outcomes

HemoLink illustrates several DBMS concepts within a single coherent scenario:

1. **Physical-unit traceability rather than only stock totals.** Exact barcodes, expiry dates and audit events connect each bag to its lifecycle.
2. **Transaction-safe, all-or-nothing allocation.** FEFO selection combines with locks and atomic PostgreSQL writes, avoiding double allocation and partially committed state.
3. **Idempotent emergency-request handling.** Network retries return the saved result rather than consuming stock again.
4. **Conditional location-based donor search.** MongoDB's 2dsphere index enables nearby matching with 10 km-to-25 km expansion only when required.
5. **Separated database responsibilities.** Relational data protects inventory correctness, while document data represents flexible donor details.
6. **Auditable outcomes for success and failure.** Shortages, no matches and unavailable matching remain inspectable instead of disappearing into transient UI messages.
7. **Independent inspection interface.** A read-only database website makes real persisted effects, constraints and joins visible during evaluation.
8. **Explicit authorization and privacy boundaries.** Editing permissions and donor-field masking depend on the user's role, with server enforcement.

These are implementation characteristics and educational contributions, **not a claim of patent novelty or clinical readiness**.

## 15. Scope, limitations and potential enhancements

### Implemented scope

The core project includes an operational website, a separate read-only database browser, **real** PostgreSQL/MongoDB storage, transactional blood allocation, location-aware donor fallback, inventory and hospital maintenance, donor profiles, request history, audit trail, reporting, CSV exports, simulated outreach, access controls and an automated test suite.

### Current boundaries

- **Simulated outreach only:** no live SMS, WhatsApp, email gateway or third-party messaging/billing service.
- **No clinical decision automation:** donor search does not assess clinical eligibility or blood-product compatibility; recorded health flags require professional review.
- **Exact blood-group matching only:** no automatic alternative-group matching or transfusion substitution logic.
- **No public production deployment or clinical certification** verified.
- **No single distributed PostgreSQL/MongoDB transaction** or cross-database referential constraint.
- **No interactive map service:** locations and distances are shown through the permitted list-style interface.
- **No automatic priority scheduling queue:** priority values describe requests without changing FEFO dispatch order.
- **List/view limits:** selected frontend tables and browser read queries have documented result limits rather than unrestricted pagination.
- **Read-only educational DB interface:** no arbitrary query console or mutation controls.
- **Docker setup supplied but not runtime-verified** in the original environment.

### Potential future work

A production-oriented version would require appropriately designed **HTTPS/reverse proxy configuration**, secure credential provisioning and authenticated database connections, tested backups/recovery, monitored operations, robust pagination, horizontal live-update transport, reliability/load testing and integration with an authorized messaging provider. Clinical deployment would additionally require domain-specific regulatory, privacy, compatibility and eligibility validation; none of those approvals is implied by this project.

## 16. Conclusion

**HemoLink demonstrates how a hybrid database architecture can support two connected emergency operations without confusing them:** dispensing real, tracked blood bags and discovering nearby donor contacts during stock shortages. PostgreSQL provides the transactional integrity needed for physical inventory and a permanent audit trail. MongoDB provides flexible donor documents and indexed geographic searching. React and Express unite both paths behind a controlled operational interface, while a separate read-only browser makes the implementation verifiable at the database level.

The result is a substantial **academic DBMS project** that brings together database normalization and constraints, document modeling, geospatial indexing, transactions, concurrency control, authentication, reporting and testing in a practical end-to-end workflow.

---

Developed as a team project for a university Database Systems course. All donor, hospital and patient records are synthetic.
