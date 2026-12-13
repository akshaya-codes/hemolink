# HemoLink project and website guide

**Blood Bank and Emergency Donor Network**  
Prepared on 17 October 2026

HemoLink is a working academic DBMS application for managing blood bags, processing hospital requests, and finding nearby donors when physical stock is insufficient. This guide explains the project, shows where each feature appears in the website, and describes what the controls and results mean.

**Completion status:** The core local application is implemented and working. The site runs at [http://127.0.0.1:8000](http://127.0.0.1:8000), both databases passed the health check, and all 33 automated tests passed again on 17 October 2026. The application is ready for local demonstration and project review.

![HemoLink overview](guide-screenshots/02-overview.jpg)

**Scope:** Real PostgreSQL and MongoDB databases power the site. Donor alerts are deliberately simulated; no real SMS is sent. Docker definitions are supplied but have not been run locally because Docker is absent. Public hosting, production operations, and clinical certification are not part of the verified delivery.

The main-page screenshots in this guide were captured on 17 October 2026. Existing requests dated 8 October are preserved demonstration history. Counts change as units are received, dispatched, quarantined, or expired; screenshots are examples rather than permanent expected totals.

<!-- page -->

## Contents

<!-- contents -->

Use the PDF bookmarks or the linked contents to jump to a topic. Sections 4 through 16 explain the website pages and forms. Sections 17 through 22 explain the database workflow, demonstration sequence, verification, and source files.

<!-- page -->

## 1 Project purpose and operating model

### The problem being solved

A blood bank needs to know which individual units remain available, which expire first, and which hospital received them. Multiple requests can arrive at the same time, so simply subtracting from a displayed count is insufficient. Each allocation must select real bags and protect them from being assigned twice.

When a request exceeds stock, staff also need a practical donor discovery path. Donor profiles contain locations and variable health metadata, which differ from the structured facts needed for physical inventory and its audit trail.

### The two response paths

**Stock available:** HemoLink selects bags using First Expiry First Out, abbreviated FEFO. It updates their status and writes dispensing audit events in one PostgreSQL transaction. The entire allocation is committed together.

**Stock insufficient:** HemoLink rolls back the stock transaction before searching MongoDB. It finds available, consenting donors of the exact requested group within 10 km of the hospital. If that first result is empty, the search expands to 25 km. No partial stock allocation is retained.

### The principal users

Administrators manage hospitals and all operational modules. Staff manage stock, donor profiles, requests, and alert simulations. Viewers inspect the system without write access and receive masked donor phone numbers without health flags.

### What a match means

A nearby donor result is a coordination lead. It is not a reservation, a confirmed donation, a compatibility decision, or medical eligibility approval. Health flags are recorded for staff review. The implemented matching rule uses exact ABO/Rh group, availability, consent, and distance; it does not automatically substitute other blood groups.

### What persists

Each bag has a unique barcode and its own status. Requests preserve outcomes and response details. Audit events preserve movements such as receipt, dispensing, quarantine, release, and expiry. Restarting the application keeps existing database contents; the seed does not reset the demonstration history.

<!-- page -->

## 2 Starting the site and signing in

![Login page](guide-screenshots/01-login.jpg)

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). The site is left running after this delivery. If it has stopped, open PowerShell in the project directory and run `pnpm dev`. The interface must already be built; use `pnpm build` after editing React or CSS. The Windows `start.ps1` helper builds and launches it.

The login form appears on the right of a wide screen and becomes the main content on narrow screens. It has Email address, Password, and Sign in controls. The demo buttons beneath the form fill and submit the corresponding synthetic local account.

| Account     | Email                 | Password       |
| ----------- | --------------------- | -------------- |
| Admin demo  | admin@hemolink.local  | DemoAdmin!2026 |
| Staff demo  | staff@hemolink.local  | DemoStaff!2026 |
| Viewer demo | viewer@hemolink.local | DemoView!2026  |

Choose **Admin demo** for a complete project walkthrough. These known credentials belong to the local academic demonstration. Sessions last eight hours. The sign-out icon in the upper-right corner invalidates the current session and returns to the login screen.

The native launcher starts PostgreSQL on loopback port 55432, MongoDB on 57017, and the website on 8000. Keep its terminal open. Stop it with Ctrl+C. The first setup requires dependency and MongoDB binary downloads; later launches use cached binaries and persistent data.

<!-- page -->

## 3 Navigation and shared screen layout

The left sidebar is the main navigation. Select a label to replace the central page. The top bar shows the current section, date on wider screens, Academic demo label, current user, role, and sign-out icon. The selected sidebar entry is highlighted.

| Sidebar entry      | URL ending | Main purpose                                             |
| ------------------ | ---------- | -------------------------------------------------------- |
| Overview           | #overview  | Network summary, group counts, recent requests           |
| Emergency dispatch | #dispatch  | Create a request and inspect allocation or donor results |
| Blood inventory    | #inventory | Inspect, receive, quarantine, release, and export bags   |
| Donor network      | #donors    | Search, register, and edit donor profiles                |
| Hospitals          | #hospitals | View hospitals and manage their details                  |
| Request history    | #requests  | Review saved outcomes and retry donor discovery          |
| Audit trail        | #audit     | Inspect unit movements and their actors                  |
| Reports            | #reports   | Compare hospital activity, outcomes, and request trends  |
| Alert simulations  | #alerts    | Inspect recorded simulated outreach                      |

The URLs share the base `http://127.0.0.1:8000/`. For example, append `#inventory` to open the bag register directly after signing in. The URL fragment selects a React page; it is not a separate database or application.

### Shared controls and messages

**Export CSV** downloads the relevant dataset. **Save** submits a dialog; **Cancel**, the close icon, or Escape dismisses it. Success messages appear briefly as a toast. Validation errors appear near the relevant form or request action.

The sidebar connection indicator reads **Live inventory connected** when the browser has an active server-sent events connection. A reconnection message indicates that refresh notifications are unavailable at that moment; it does not itself prove the databases are down. Refresh the page or check the health endpoint if needed.

On narrower screens the sidebar becomes an icon rail and some top-bar details are hidden. The navigation links retain accessible labels. Wide tables can scroll horizontally within their table region.

<!-- page -->

## 4 Overview page

![Overview page](guide-screenshots/02-overview.jpg)

**Where:** Select Overview. The heading reads **Ready for the moments that matter.** The New emergency request button is beside the heading. The large banner below provides a second shortcut, Open emergency dispatch.

| Summary card    | Meaning                                                               |
| --------------- | --------------------------------------------------------------------- |
| Available units | Bags currently marked available after expiry processing               |
| Active donors   | Donors whose availability and contact consent are both enabled        |
| Open requests   | Pending, awaiting donors, no donors, or matching unavailable requests |
| Expiring soon   | Available bags with expiry from today through today plus seven days   |

The **Blood availability** panel shows all eight groups: A+, A-, B+, B-, AB+, AB-, O+, and O-. Each card shows available units and a stock label. Zero is No stock; one to three units is Low stock; four or more is In stock. A due-soon badge appears where applicable. View inventory opens the full register.

Further down, **Recent requests** shows the latest five requests with hospital, date, group, unit quantity, and status. View all opens Request history. The neighboring A shared response panel explains stock allocation and donor fallback.

**Captured example:** The overview screenshot shows 56 available units, 56 available consenting donors, three open requests, and 19 expiring-soon units. These values reflect the capture time on 17 October. Earlier units expired correctly, and new demonstration actions can change counts; the data was not reset for this guide.

<!-- page -->

## 5 Emergency dispatch form

![Emergency dispatch form](guide-screenshots/03-dispatch.jpg)

**Where:** Select Emergency dispatch. The left panel, Create a request, contains the form. The right side initially explains the response paths and shows the network inventory. On narrow screens the panels stack vertically.

| Form control        | What to select or enter                                     |
| ------------------- | ----------------------------------------------------------- |
| Requesting hospital | An active hospital; its coordinates center the donor search |
| Blood group         | One exact ABO/Rh group using the eight selection buttons    |
| Quantity units      | A whole number from 1 to 100                                |
| Priority            | Emergency, Urgent, or Routine; this labels the request      |
| Coordination note   | Optional operational context, up to 500 characters          |

Below the fields, the stock strip shows the selected group's availability and next available expiry. The Request and allocate button submits the request. Viewer accounts cannot submit it. Avoid patient identifiers in the coordination note.

Priority is recorded and displayed; it does not create a waiting queue or change FEFO order. A hospital's Request blood shortcut opens this page, but you should still verify the requesting hospital in the dropdown before submitting.

After submission, the right panel shows the actual result. Changing form inputs clears that result and creates a new request key. After an uncertain network error, Retry the same request retains the key to avoid duplicate stock deduction. Repeating the same payload and key returns its saved response.

<!-- page -->

## 6 Allocation results and request statuses

The dispatch result appears beside or below the form, and the same saved response can later be opened from Request history. A request is fulfilled from inventory only when every requested unit can be allocated in the transaction.

| Result or status     | What it means and what to do next                                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| dispatched           | All units were allocated. The response lists bag barcodes, blood groups, and expiry dates. Check Audit trail for the dispensing records.                         |
| awaiting donors      | Stock was insufficient and rolled back. Matching donors were found. Review the list and optionally record simulated alerts.                                      |
| no donors            | Stock was insufficient and no available consenting exact-group donors were found within 25 km. Review other operational options outside the app.                 |
| matching unavailable | Stock was preserved, but donor discovery failed. Open the request and retry donor matching when the service recovers.                                            |
| pending              | A request record exists without a final saved response, for example after an allocation error. A client retry using the same key can safely continue processing. |

### Successful allocation

The result heading is Allocation committed. The table identifies exactly which bags were selected and their expiries. A confirmation explains that the inventory update and dispensing audit were committed together. Network stock counts refresh after the successful change.

In the preserved demonstration, request 1 selected O- bags BB-DEMO-0066 and BB-DEMO-0067, whose expiries were 10 and 13 October. This is historical allocation evidence. Those original bags are not available to be dispatched again on 17 October.

### Reading a shortage correctly

The response reports how many units were available at the time of the request, the requested quantity, the search radius, and whether inventory was rolled back. A shortage does not consume the few units that happened to be selected. Donor discovery also does not create a physical unit in inventory.

<!-- page -->

## 7 Nearby donor response

![Saved donor fallback response](guide-screenshots/11-donor-response.jpg)

**Where:** In a shortage dispatch result, or Request history then View response. The example shows preserved request 3. Its AB- search expanded to 25 km and found seven donor profiles approximately 16.76 km from CMC Vellore.

The result starts with request ID, available versus requested units, and an inventory-unchanged explanation. Below it, each match shows the donor name, exact blood group, contact number, last recorded donation, and distance. Viewer contacts are masked and health flags are omitted.

The first search is within 10 km. Expansion to 25 km happens only when that first search finds zero matches. If there are some 10 km matches, the application does not automatically expand to collect more donors. Each nearby response is capped at 100 matches and sorted by MongoDB proximity.

**Simulate donor alerts** records outreach examples in PostgreSQL. It sends no SMS. **Retry donor matching**, available on eligible saved shortage requests, refreshes the donor search while leaving inventory unchanged. It does not reattempt bag allocation.

Saved responses are historical snapshots. A donor may have changed availability or consent since the original request. The simulation action rechecks current availability and consent before logging an alert; staff should also confirm current circumstances before any real-world contact.

<!-- page -->

## 8 Blood inventory page

![Blood inventory page](guide-screenshots/04-inventory.jpg)

**Where:** Select Blood inventory. Group availability cards appear at the top. Receive units and Export CSV are near the heading. Group and status filters sit above the Blood bag register. Admins also see Run expiry check.

The register displays **Bag barcode**, **Blood group**, **Collected**, **Expires**, **Status**, and **Action**. It is sorted by earliest expiry, with bag ID as a stable secondary register order. At most 1,000 rows are shown. Filtering the register does not turn the group cards into a separate stock ledger; the cards summarize overall inventory.

| Bag status  | Counts as available            | Permitted interface action           |
| ----------- | ------------------------------ | ------------------------------------ |
| available   | Yes, until its expiry day ends | Quarantine                           |
| quarantined | No                             | Release, provided it has not expired |
| dispatched  | No                             | No release or quarantine action      |
| expired     | No                             | No release or quarantine action      |

Selecting Quarantine or Release opens a confirmation dialog identifying the bag. The action writes an audit event. Dispatched and expired units cannot be returned through these controls.

Expiry is checked by a scheduled job and before inventory/dispatch operations. Dates use Asia/Kolkata. A unit whose label expires today remains eligible through that calendar day; older available bags are marked expired and excluded from dispatch. Run expiry check performs the same expiry pass manually for an administrator.

Export CSV downloads the bag ledger, including barcode, group, collection date, expiry date, and status. The export is the full inventory dataset, not just the rows currently shown by the on-screen filters.

<!-- page -->

## 9 Receiving and managing physical units

![Receive blood units dialog](guide-screenshots/12-receive-units.jpg)

**Where:** Blood inventory then Receive units. Staff and Admin can open this dialog. It asks for Blood group, Quantity units, Collection date, and Expiry date. Quantity must be a whole number from 1 to 100. The collection date defaults to today's date.

Enter the actual labelled expiry. The server rejects collection dates in the future, already-expired receipts, invalid calendar dates, and an expiry earlier than collection. Save creates one bag record per unit, each with a generated unique barcode. Each record also receives a receipt audit event in the same transaction.

### Example sequence

1. Receive two units of the desired group with valid dates.
2. Filter the register by that group and inspect the new barcodes.
3. Open Audit trail to confirm the Received events.
4. Quarantine one available bag if it should be held from allocation.
5. Release it only after staff approval and only while its expiry remains valid.

Quarantine changes availability without erasing the record. A dispatched unit remains part of history but cannot be released through the site. Available bags that pass their expiry are excluded and audited by expiry processing. The application does not assume a universal shelf life; it relies on each bag's recorded label date.

The persisted demonstration includes two AB+ units received on 8 October. Reopening the site does not receive those units again because the original records are retained.

<!-- page -->

## 10 Donor network page

![Donor network page](guide-screenshots/05-donors.jpg)

**Where:** Select Donor network. A name search box and blood-group dropdown are beneath the heading. The donor count reflects the displayed, filtered list. Register donor appears near the heading for Staff and Admin.

Each card shows initials, full name, blood group, city, coordinates, phone number, and a state label. Available means both the availability and consent flags are enabled. Inactive means at least one of those conditions is disabled. The directory can still display inactive profiles; nearby matching excludes them.

The name search filters the loaded profiles without changing database records. The blood-group filter requests profiles for the selected group. The directory loads up to 500 profiles, alphabetically by name. This project uses the specification's permitted list interface rather than an external map service.

For Staff and Admin, View and edit opens the profile dialog. Register donor opens the same type of form with defaults. Viewer accounts can inspect the directory but have no registration/edit action. Their phone numbers are masked and the API omits health flags.

**Coordinate order:** The card displays the stored pair as longitude then latitude. The hospital card displays labelled latitude N and longitude E, so the visual order differs there. The named form fields should always be followed rather than copying an unlabelled pair into the wrong fields.

Health flags are inside the profile dialog, not all shown on the directory card. Do not interpret a green availability label as clinical approval. The exact form fields and their effects are described in the next section.

<!-- page -->

## 11 Donor profile fields

**Where:** Donor network then Register donor or a card's View and edit button. Existing values populate the edit dialog. Save submits the profile; Cancel, the close icon, or Escape leaves it unchanged.

| Field              | Meaning and effect                                                         |
| ------------------ | -------------------------------------------------------------------------- |
| Full name          | Required donor display name, 2 to 120 characters                           |
| Blood group        | One exact ABO/Rh group used for matching                                   |
| Phone              | Contact text validated for a plausible phone format; not proof of identity |
| City               | Human-readable place label, separate from the coordinates                  |
| Longitude          | Numeric east-west coordinate, from -180 to 180                             |
| Latitude           | Numeric north-south coordinate, from -90 to 90                             |
| Availability       | Whether the donor is currently available for matching                      |
| Consent to contact | Whether contact consent is recorded; required for nearby matches           |
| Last donation      | Optional recorded donation date for staff review                           |
| Hemoglobin level   | Optional recorded g/dL value; numeric bounds validate storage              |
| Medications        | Comma-separated values become an embedded list                             |
| Staff review note  | Optional additional context, up to 1,000 characters                        |

The API converts the named coordinates to a MongoDB GeoJSON Point stored as `[longitude, latitude]`. A mandatory 2dsphere index supports proximity queries. Availability and consent can be changed without deleting the donor profile.

The health fields record information; the matching function does not automatically approve or reject a donor based on donation interval, medication, or hemoglobin. Staff must make that assessment outside the automated matching rule. The interface provides no donor appointment scheduling, identity verification, or self-service donor portal.

When reviewing an old request, remember that its response contains an earlier donor snapshot. Refresh matching to obtain a current discovery result. Alert simulations separately recheck current availability and consent.

<!-- page -->

## 12 Hospitals page

![Hospitals page](guide-screenshots/06-hospitals.jpg)

**Where:** Select Hospitals. Cards list the receiving centers. Each shows hospital name, address, contact information, coordinates, active/inactive status, and a Request blood shortcut. Admins also see Add hospital and Edit details.

The hospital form contains Hospital name, Contact information, Location and address, Status, Longitude, and Latitude. Name, address, contact, and coordinates are required. Coordinate bounds match the donor form. Saving edits the existing record instead of deleting its history.

The stored coordinates are the center of the 10 km and 25 km searches. An incorrect location can produce a technically valid but geographically wrong donor result. The donor's city label and the hospital's address label do not replace the numeric coordinates used by MongoDB.

Inactive hospitals remain visible with their history, but the dispatch dropdown includes only active hospitals. Request blood opens the dispatch page; confirm the actual selection in the Requesting hospital dropdown before submitting. The shortcut does not prefill a different hospital automatically.

The demonstration includes CMC Vellore, VIT Health Centre, Sri Narayani Hospital, and Chennai Referral Hospital. These are illustrative project records and do not indicate a live partnership or connected clinical service.

Only Admin can create or edit hospital records. Staff and Viewer accounts can inspect the cards. The site has no hospital deletion action, which helps preserve related request and audit history.

<!-- page -->

## 13 Request history page

![Request history page](guide-screenshots/07-requests.jpg)

**Where:** Select Request history. The page has an outcome filter, displayed record count, Export CSV, and a table of the latest 500 requests. Rows show Request and date, Hospital, Blood and units, Priority, Outcome, and View response.

The formatted reference, such as REQ-0003, corresponds to numeric request ID 3 in the database. Priority shows the recorded operational label. Outcome distinguishes committed inventory allocation from donor fallback or a pending/error state.

View response opens a dialog with the hospital, group, quantity, saved result, and its available actions. A dispatched response lists allocated bags. A donor response lists matches and radius. Historical response values may differ from today's inventory because they describe the request when it was processed.

### Retrying discovery

For Awaiting donors, No donors, and Matching unavailable, Staff and Admin can select Retry donor matching. This reruns geographic discovery for the same request and refreshes its stored donor response. It leaves inventory unchanged and does not create a new stock allocation. A fulfilled request cannot use that action.

If stock has since been received and should now be allocated, create a new emergency request rather than expecting donor retry to issue bags. A network-uncertain submission should first be retried with the original request key, using the dispatch form's retry behavior, to prevent duplicate allocation.

The displayed filter applies to the table. Export CSV downloads request records across the dataset, not just the current outcome filter. There is no manual mark-as-fulfilled or donor-confirmation workflow in this version.

<!-- page -->

## 14 Audit trail page

![Audit trail page](guide-screenshots/08-audit.jpg)

**Where:** Select Audit trail. A blood-group filter and Export CSV appear above Inventory events. The table shows the latest 500 events, most recent first.

Each row contains **Timestamp IST**, **Blood bag**, **Blood group**, **Event**, **Hospital and request**, and **Actor**. Dispensing events identify their receiving hospital and request. Stock events with no hospital display Blood bank. When an actor is absent, the interface uses Expiry scheduler as the display fallback.

| Event       | Why it appears                                     |
| ----------- | -------------------------------------------------- |
| received    | One new physical bag was added                     |
| dispatched  | One bag was committed to a hospital request        |
| expired     | A previously available unit passed its expiry date |
| quarantined | Staff placed a unit on hold                        |
| released    | A valid quarantined unit returned to availability  |

Audit rows are the stock movement history, not the donor contact history. Simulated outreach has its own page. A shortage does not write dispensing events because its allocation transaction rolls back. Successful stock updates and dispensing audit rows are committed together.

Database constraints connect an audit event to the correct bag and blood group, and connect a dispensing event to the correct hospital and request. A unique partial index prevents a second dispensing audit for the same bag. The interface provides no audit editing or deletion controls.

The group filter changes the visible table. The CSV export includes the audit dataset across groups and carries numeric related-record IDs. It is intended for review and analysis, rather than as a replacement for the relational database constraints.

<!-- page -->

## 15 Reports page

![Reports page](guide-screenshots/09-reports.jpg)

Select Reports to open **Network insights**. The summary cards show dispatched units, total requests, active partner hospitals, and available consenting donors. Hospital activity compares request count and committed dispatched units per hospital. Request outcomes counts each stored status. The chart below shows daily request volume in the past seven days.

The captured history includes older requests from 8 October and a new request from 17 October. The seven-day chart includes only recent activity, while the summary and outcomes also count older records. The captured all-time total is four requests. Export CSV here downloads request records, rather than a picture of the chart or a separate report workbook.

| Area              | What the values represent                                           |
| ----------------- | ------------------------------------------------------------------- |
| Dispatched units  | Physical bags issued through committed allocations                  |
| Total requests    | All stored requests, including shortages and pending outcomes       |
| Partner hospitals | Currently active hospital records                                   |
| Donor network     | Donors with both availability and contact consent enabled           |
| Hospital activity | Request count and successfully dispatched unit total per hospital   |
| Request outcomes  | Counts grouped by recorded status, with relative bars               |
| Seven day chart   | Request counts for recorded days within the recent seven-day window |

Hospital activity preserves records for inactive hospitals too, while the Partner hospitals summary counts active hospitals. A donor fallback is a request outcome, not dispatched stock. Use the printed counts alongside the bars; they show actual records rather than an estimated medical demand forecast.

<!-- page -->

## 16 Alert simulations page

![Alert simulations page](guide-screenshots/10-alerts.jpg)

Select Alert simulations to inspect the Simulation log. The columns are Alert and date, Donor, Hospital and request, masked Phone, and Status. New entries originate from Simulate donor alerts on a matching shortage response.

No real SMS, email, or WhatsApp message is sent. The database stores a simulation record and masked contact snapshot. The pair of request ID and donor ID is unique, so repeating simulation for the same pair does not create duplicates. Current availability and contact consent are checked again before logging.

The existing demonstration has seven simulated alerts for request 2. They prove the logging path, not actual contact or donor attendance. There is no message delivery receipt, external provider integration, scheduling queue, or confirmed-donation status.

The prominent notice at the top identifies the simulated nature of the feature. The log shows up to the latest 500 entries. An alert reference such as ALT-0001 identifies the simulation record, while the separate request number links its meaning to a blood request. The phone is stored as a masked snapshot, even when the operator can view full numbers elsewhere.

To inspect the originating context, open Request history and select View response for the listed request. Repeating the simulation may return zero newly recorded alerts because the existing request/donor pairs are already present. That result is deduplication working correctly.

<!-- page -->

## 17 Application architecture and allocation workflow

The browser runs React with Tailwind and custom styling. It calls the Express API over the local HTTP server. Express validates data, checks sessions/roles/CSRF, and connects to PostgreSQL through pg and MongoDB through Mongoose. The built interface is served from the dist directory.

### Ordered dispatch workflow

1. Validate the active hospital, exact group, integer quantity, priority, and note.
2. Persist a PostgreSQL request with a unique idempotency key.
3. Lock processing for that request so simultaneous retries serialize.
4. Begin a transaction, serialize allocation for the selected group, and handle expiry.
5. Select the earliest-expiring available bags with row locks.
6. If sufficient, mark them dispatched, write dispensing audits, save the response, and COMMIT.
7. If insufficient, ROLLBACK first, then query MongoDB at 10 km and, if empty, 25 km.
8. Save the shortage/discovery outcome separately and notify the interface to refresh.

The required selection is preserved exactly in the backend:

```sql
SELECT * FROM blood_bags
WHERE blood_type = $1 AND is_available = TRUE
ORDER BY expiry_date ASC
LIMIT $2 FOR UPDATE;
```

The request record is deliberately outside the allocation transaction, so shortage history survives rollback. Bag changes, dispensing audit, and a successful saved response are atomic within PostgreSQL. MongoDB discovery occurs afterward on the shortage path; the application does not claim a distributed transaction across both databases.

Row locks protect selected units. Group advisory locks avoid false transient shortages when simultaneous same-group allocations wait. Per-request locks and saved responses prevent repeated deduction after retries. The unique bag-dispensing audit constraint adds another safeguard.

A process-local server-sent events bus tells connected clients to refetch committed data. It supports this single-instance demo. Multiple deployed API instances would need a shared notification transport.

<!-- page -->

## 18 Database design and relationships

### PostgreSQL

| Table                  | Main facts stored                                                               |
| ---------------------- | ------------------------------------------------------------------------------- |
| hospitals              | Name, address, contact, coordinates, active flag                                |
| blood_bags             | Unique barcode, group, collection/expiry dates, availability, status            |
| requests               | Hospital, group, quantity, creator, priority, retry key, status, saved response |
| audit_events           | Bag movement, time, group, optional hospital/request, actor                     |
| app_users and sessions | Role-based accounts, password hashes, expiring hashed-token sessions            |
| alert_simulations      | Request/donor snapshot, masked phone, simulation message and time               |

A hospital has many requests. A request's allocated bags are connected through audit_events, which reference both the request and each bag. One bag can have several lifecycle events but at most one dispensing event. Users create requests and may be actors on inventory events.

The expiry date has a B-tree index. Available-group/expiry indexing supports FEFO, and the required audit composite index is on blood_type and event_timestamp descending. Foreign keys, status checks, and unique constraints protect relationships and duplicate issuance. Saved response JSON is a deliberate snapshot for historical review and idempotent replay.

### MongoDB

Donors are documents containing name, group, phone, city, availability, contact consent, a GeoJSON Point, embedded health flags, and timestamps. Location is stored as longitude then latitude. A mandatory 2dsphere index makes the near query possible. Maximum search distances are 10,000 and 25,000 meters.

Health flags group related optional metadata within the profile, avoiding separate relational columns/tables for every detail. Alert history stores the donor ID as a string and a snapshot; it is not a cross-database foreign key. Current consent is therefore rechecked before simulation.

The native development database contents live in .local/postgres and .local/mongo. Test databases are separate and disposable. Source archives exclude live database files, sessions, installed packages, and local environment secrets.

<!-- page -->

## 19 Roles security and operational limits

| Capability                           | Admin | Staff | Viewer                           |
| ------------------------------------ | ----- | ----- | -------------------------------- |
| Read main modules and export CSV     | Yes   | Yes   | Yes                              |
| Dispatch and receive units           | Yes   | Yes   | No                               |
| Quarantine and release valid units   | Yes   | Yes   | No                               |
| Register and edit donors             | Yes   | Yes   | No                               |
| Edit hospitals and run manual expiry | Yes   | No    | No                               |
| Retry matching and simulate alerts   | Yes   | Yes   | No                               |
| Full donor contact and health flags  | Yes   | Yes   | Masked phone and no health flags |

The server enforces permissions even if someone bypasses disabled or hidden interface buttons. Passwords use salted scrypt hashes. Random session tokens are stored as hashes, and the browser receives an HttpOnly cookie. Sessions expire after eight hours. Mutations require JSON and a CSRF token, with browser origin checks, security headers, payload validation, and rate limits.

Login allows 30 attempts per 15 minutes per address; mutation requests allow 120 per minute. Internal errors receive trace identifiers. Server stacks stay in logs rather than being returned to the browser. CSV cells escape formula-like prefixes before export.

### Scope limits

There is no public registration, password recovery, staff account-management interface, clinical approval engine, external map provider, or messaging provider. The local launcher binds services to loopback and uses known demonstration credentials. It is designed for academic demonstration, not public internet exposure.

Public operation would require HTTPS, managed secrets, authenticated MongoDB, account lifecycle controls, backups and recovery testing, monitoring, load tests, and a shared event transport for multiple instances. These operational tasks are not implied to be complete by a successful local test run.

<!-- page -->

## 20 A practical demonstration sequence

Use Admin demo. The following steps explain the project without resetting or deleting existing records. Write actions intentionally change the local demonstration data.

1. **Overview:** Identify the available-unit, active-donor, open-request, and expiring-soon cards. Explain the low-stock threshold and inspect all eight groups.
2. **Inventory:** Show earliest expiry order. Filter by group and status, then inspect existing expired and quarantined examples. Point to receipt and export controls.
3. **Successful request:** Choose an active hospital and a group with at least two available units. Request two units. Compare the selected expiries with the register. Check the new request and dispensing audits.
4. **Shortage:** For a group with n units, request n plus one, provided the quantity stays within 100. Confirm the response reports rollback and that availability does not fall.
5. **Expansion:** At CMC Vellore, request one AB- unit while AB- stock is zero. The seeded matching AB- donors are about 16.76 km away, demonstrating 25 km expansion after an empty 10 km search.
6. **No donors:** Select the Chennai referral record and AB- while stock is zero. The Vellore donor cluster is outside 25 km, demonstrating an explicit no-donor outcome.
7. **Simulations:** From a matching shortage response, simulate alerts and inspect Alert simulations. Repeat to demonstrate deduplication; no real message is sent.
8. **Maintenance:** Receive valid units, inspect their unique barcodes and receipt events, then quarantine/release an appropriate available unit.
9. **History and reports:** Open a saved response, inspect outcome counts, and compare hospital activity. Explain why a seven-day chart differs from all-time totals.
10. **Permissions:** Sign out and use Viewer demo to show masked contacts and absent write controls. Return to Admin demo for a complete walkthrough.

The original seed had O- stock of three; the retained demo now has one available O- unit and some older units have expired. Use the current displayed count for the success scenario rather than assuming the original totals. The seed preserves existing data and is not a reset command.

<!-- page -->

## 21 Verification and completion status

The application was started and both PostgreSQL and MongoDB reported healthy on 17 October 2026. Admin sign-in and all nine main pages were inspected. Fresh screenshots were captured for this guide, and the inspected browser session had no captured console warnings or errors.

| Check                                         | Latest result                                                     |
| --------------------------------------------- | ----------------------------------------------------------------- |
| Unit tests                                    | 8 passed on 17 October 2026                                       |
| Real PostgreSQL and MongoDB integration tests | 25 passed on 17 October 2026                                      |
| Interface production build                    | Previously passed on 9 October; built assets run successfully now |
| Database health                               | Both healthy on 17 October                                        |
| Current browser navigation                    | All nine main pages load                                          |
| Docker build and startup                      | Definitions provided; runtime unverified because Docker is absent |

The integration suite covers FEFO and audit commits, shortage rollback, actual geospatial queries, radius expansion, no-donor outcomes, expiry exclusion, simultaneous allocations, retry idempotency, injected SQL/MongoDB failures, consent checks, alert deduplication, permissions, sessions, CSRF, origin/payload rejection, CRUD, relational constraints, reports, exports, and health.

Tests run against dedicated databases on ports 55433 and 57018. They do not truncate the live demonstration database. Expected fault-injection messages in test logs are part of successful negative tests; inspect the final pass/fail summary to interpret the run.

### What is complete

The core academic local application, source, schemas, executable seed, setup instructions, interface, tests, checklist, and this project/site guide are delivered. Simulated alerts and a donor list are the specified implementation choices, not a claim of real outreach or a live map.

### What remains outside that completion claim

Docker execution, public deployment, production operations, real messaging, and clinical validation remain unverified or unimplemented as described earlier. The earlier academic report content is Markdown; this illustrated guide is a PDF, but it is not a certified reproduction of the original university Word templates or their page minima.

<!-- page -->

## 22 Source files commands and troubleshooting

| Location                                  | What to look for                                                 |
| ----------------------------------------- | ---------------------------------------------------------------- |
| src/App.jsx and src/styles.css            | Page components, forms, navigation, responsive layout            |
| server/app.mjs                            | API routes, sessions, permissions, exports, live updates, errors |
| server/dispatch.mjs                       | Exact FEFO query, transactions, locks, rollback and fallback     |
| server/inventory.mjs                      | Receipt, expiry, quarantine and release                          |
| server/matching.mjs and server/models.mjs | Geographic query and donor document schema/indexes               |
| database/schema.sql                       | Relational tables, constraints and indexes                       |
| scripts/seed.mjs and scripts/local.mjs    | Faker sample data and native startup                             |
| tests and docs                            | Automated tests, API/reference reports, checklist and evidence   |

### Useful commands

```text
pnpm install --frozen-lockfile
pnpm build
pnpm dev
pnpm check
pnpm test
pnpm test:integration
```

For existing database servers, copy .env.example to .env, configure the connection strings, and use pnpm db:init, pnpm db:seed, then pnpm start. The native pnpm dev launcher deliberately uses its own portable databases. See README for configuration and Docker commands.

**Site refuses the connection:** Start the local launcher and wait for HemoLink running. If startup fails, keep the error and retry only after the failed process stops. Do not delete persistent database directories as a routine recovery step.

**Inventory differs from screenshots:** Check calendar expiry and earlier actions. **No donor matches:** Check hospital coordinates, exact group, availability, consent, and radius. **Matching unavailable:** Retry discovery from history after MongoDB recovers. **Viewer cannot save:** Use an authorized Staff or Admin demo session. **Session expired:** Reload and sign in again. **Live indicator reconnects:** Check the running server and refresh the page.

For a project presentation, follow the demonstration sequence and explain the UI result, the relevant API, and the database guarantee together. The key distinction is atomic physical stock allocation followed by indexed donor discovery only after shortage rollback.
