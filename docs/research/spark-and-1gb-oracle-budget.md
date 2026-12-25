# Firebase Spark Quota Ceilings & 1 GB RAM Rocky Linux 9.6 Oracle VM Memory Budget

- **Ticket**: [bitt-ar/Qalart#3](https://github.com/bitt-ar/Qalart/issues/3)
- **Parent Map**: [bitt-ar/Qalart#1](https://github.com/bitt-ar/Qalart/issues/1)
- **Date Verified**: 2026-12-25 (all primary documentation verified against live December 2026 revisions)
- **Target Runtime**: Firebase Spark (no-cost) plan + Oracle Cloud Always Free `VM.Standard.E2.1.Micro` (1 GB RAM, Rocky Linux 9.6, `systemd` cgroups v2, `Nginx`, Node.js 20, `sharp` / `libvips`, `firebase-admin`)

---

## Executive Summary

1. **Firebase Spark Hard Ceilings**:
   - **Cloud Firestore (Standard / Native edition)**: **1 free database per project**, resetting daily around **midnight Pacific Time (`America/Los_Angeles`)**: **50,000 document reads/day**, **20,000 document writes/day**, **20,000 document deletes/day**, **1 GiB total stored data** (including document metadata and all single-field + composite indexes), **10 GiB/month outbound network egress**, and **200 composite indexes max** (vs. 1,000 on Blaze). **Managed TTL deletes, PITR, Backups, Restore, and Clone are completely unavailable on Spark** without enabling billing, and **Cloud Storage / Cloud Functions are unavailable on Spark**. Unlike Realtime Database (100 simultaneous connections on Spark), **Cloud Firestore has no hard concurrent connection limit**—practical concurrency is bounded by the daily 50k read / 20k write / 10 GiB monthly egress caps.
   - **Firebase Authentication**: Standard Google Sign-In is **no-cost** on classic Firebase Authentication (unlimited registered accounts; 100M anonymous accounts; 100 new accounts/hour/IP). If upgraded to **Firebase Authentication with Identity Platform** on Spark, usage is capped at **50,000 MAUs/month** *and* an instrumentless daily cap of **3,000 Tier 1 Daily Active Users (DAUs)/day**. Phone/SMS auth is unavailable on Spark.
   - **Firebase Cloud Messaging (FCM HTTP v1)**: **100% free with no total message cap** on Spark. Enforces a default project throughput quota of **600,000 messages/minute**, an Android single-device ceiling of **240 messages/minute** and **5,000 messages/hour**, a **collapsible-message burst bucket of 20 messages per app/device (refilling 1 message every 3 minutes)**, a **4,096-byte (4 KiB)** payload limit (2,048 bytes for topics), and a **500-message batch cap** per `sendEach()` / `sendEachForMulticast()` call in `firebase-admin`.
2. **Backend `onSnapshot` / `collectionGroup` Accounting & 100% Quota Exhaustion**:
   - Unlike mobile/web SDKs, **`firebase-admin` (`@google-cloud/firestore`) has zero disk-backed offline persistence**—its `resumeToken` exists solely in Node.js process RAM (`dev/src/watch.ts`).
   - **Idle > 30 minutes while connected**: Costs **0 document reads**. Firestore's `Listen` stream pushes a `NO_CHANGE` heartbeat with a fresh `resumeToken` roughly every **30 seconds**; periodic gRPC stream refreshes reconnect immediately with that fresh `resumeToken`.
   - **Process restart (`systemctl restart`, deploy, crash) or network outage > 30 minutes**: Loses or invalidates `resumeToken` and **re-bills the entire matching result set as a brand-new query (`max(1, N)` reads)**. Watching `db.collectionGroup('entries')` on the backend is a severe Spark quota hazard if historical or multi-shop **Tickets** match, and every status transition out of a filtered listener (`'calling' -> 'served'`) charges an additional removal read. **Stateless HTTP dispatch from the authenticated Caller Identity to the Oracle VM eliminates backend Firestore `onSnapshot` reads completely (0 listener reads/day)**—and eliminates loading `@google-cloud/firestore` + `@grpc/grpc-js` on the VM if turn-alert dispatch only needs `firebase-admin/auth` + `firebase-admin/messaging`.
   - **At 100% Spark daily quota**: Firestore blocks the exhausted operation bucket until midnight PT with **gRPC status `8` (`RESOURCE_EXHAUSTED`) / HTTP `429`**. Critically, in `@google-cloud/firestore`, `Watch` treats `RESOURCE_EXHAUSTED` as retryable with `60s ± 50%` backoff (`watch.ts:419-421`), fails after **`MAX_RETRY_ATTEMPTS = 10`** (~10 minutes, `backoff.ts:62, 256-259`), invokes `onError(Error('Exceeded maximum number of retries allowed.'))`, and **permanently terminates the listener**—meaning a backend `onSnapshot` listener **does not self-heal at midnight PT** without explicit application re-subscription logic.
3. **1 GB RAM Rocky Linux 9.6 Memory Budget**:
   - On `VM.Standard.E2.1.Micro` (~`960–984 MiB` kernel-visible `MemTotal`), minimal Rocky Linux 9.6 kernel slab + `systemd` daemons (`~190–240 MiB`), `Nginx` (`worker_processes 1`, `~10–18 MiB`), and mandatory kernel atomic/page-cache headroom (`~65–80 MiB`) leave a **hard safe user-space ceiling of ~620–680 MiB** (recommended steady-state Node.js RSS **<= 250–320 MiB**).
   - **Mandatory Single Unified Node.js 20 Service**: Running **one unified Node.js 20 `systemd` service** (handling **Catalog** WebP uploads, stateless FCM turn-alert dispatch, active-**Ticket** SSE streams, and streaming CSV batch jobs) saves **~80–115 MiB of duplicated baseline RSS** compared to two separate services (`foodq-image-api` + `foodq-notifier`) by avoiding a second V8 Isolate, second `libuv` threadpool, and duplicated `firebase-admin` / `node_modules` heap.
   - **`sharp` (`libvips`) `1200x1200` WebP Spikes**: A single serialized 12 MiB upload adds **~22–50 MiB** transient native RAM for baseline JPEG/WebP (via DCT/block shrink-on-load + `webpsave.c`'s `5.49 MiB` contiguous `1200×1200×4` frame buffer + `libwebp` VP8 state), or **~95–130 MiB** for a 25 MP progressive JPEG / interlaced PNG. Combining `sharp.cache(false)` (saves **50 MiB** retained cache), explicit `sharp.concurrency(1)`, an **in-process 1-permit async upload semaphore** (preventing `UV_THREADPOOL_SIZE` from multiplying spikes 4×), `limitInputPixels: 25_000_000`, and **`LD_PRELOAD=/usr/lib64/libjemalloc.so.2`** (with `MALLOC_ARENA_MAX=2` fallback) eliminates glibc arena fragmentation ratcheting.
   - **SSE Memory Cost (50–500 Waiting Tickets)**: With Nginx TLS termination + `proxy_buffering off` to local Node.js HTTP/1.1, each idle open SSE connection costs **~30–65 KiB full-stack** (`~12–25 KiB` inside Node.js, `~10–24 KiB` in Nginx, `~8–16 KiB` in Linux kernel sockets)—totaling just **~1.5–3.3 MiB for 50 concurrent Tickets** and **~15–32.5 MiB for 500 concurrent Tickets**.
   - **Hard Guardrails**: Node `--max-old-space-size=256` (overriding Node 20's dangerous `~480–512 MiB` default on 1 GB RAM), `systemd` `MemoryHigh=420M`, `MemoryMax=520M`, `MemorySwapMax=256M`, `OOMPolicy=kill`, and a **2 GiB XFS-safe `dd`-allocated `/swapfile`** (`vm.swappiness=10`).

---

## Part 1 — Firebase Spark Plan Hard Ceilings, Listener Read Accounting & Quota Exhaustion

### 1.1 Exact Firebase Spark (No-Cost) Hard Quotas

All figures below are taken directly from the official Firebase Pricing table ([firebase.google.com/pricing](https://firebase.google.com/pricing)), Firestore Usage and Limits ([firebase.google.com/docs/firestore/quotas](https://firebase.google.com/docs/firestore/quotas)), Google Cloud Firestore Native Quotas ([docs.cloud.google.com/firestore/quotas](https://docs.cloud.google.com/firestore/quotas)), Firebase Authentication Limits ([firebase.google.com/docs/auth/limits](https://firebase.google.com/docs/auth/limits)), and FCM Throttling and Quotas ([firebase.google.com/docs/cloud-messaging/throttling-and-quotas](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas)).

#### Cloud Firestore (Spark No-Cost Tier)

| Resource / Dimension | Spark Hard Ceiling | Reset / Scope | Primary Source |
| :--- | :--- | :--- | :--- |
| **Free databases per project** | **1 database** (creating additional databases requires Blaze) | Project-wide | [Firestore Quotas — Free quota](https://firebase.google.com/docs/firestore/quotas#free-quota) |
| **Document reads (Standard edition)** | **50,000 reads / day** | Daily, ~midnight Pacific Time (`America/Los_Angeles`) | [Firestore Quotas — Free quota](https://firebase.google.com/docs/firestore/quotas#free-quota); [Firestore Billing](https://firebase.google.com/docs/firestore/pricing#free-quota) |
| **Document writes (Standard edition)** | **20,000 writes / day** | Daily, ~midnight Pacific Time | [Firestore Quotas — Free quota](https://firebase.google.com/docs/firestore/quotas#free-quota) |
| **Document deletes (Standard edition)** | **20,000 deletes / day** | Daily, ~midnight Pacific Time | [Firestore Quotas — Free quota](https://firebase.google.com/docs/firestore/quotas#free-quota) |
| **Stored data** | **1 GiB total** ($2^{30}$ bytes; includes document paths, field names, values, and all single-field & composite index entries) | Sampled daily, averaged monthly | [Firestore Billing — Database storage size](https://firebase.google.com/docs/firestore/pricing#storage-size) |
| **Outbound network egress** | **10 GiB / month** ($2^{30}$ bytes/GiB; serialized payload size; excludes TLS/SSL overhead and Security-Rules-denied requests; inbound is free) | Monthly | [Firestore Billing — Network bandwidth](https://firebase.google.com/docs/firestore/pricing#network) |
| **Concurrent client connections** | **No hard connection cap** (unlike Realtime Database, which caps Spark at **100** simultaneous connections) | Bounded only by read/write/egress quotas | [Firebase Pricing](https://firebase.google.com/pricing); [Firestore Quotas](https://firebase.google.com/docs/firestore/quotas); [Real-time queries at scale](https://firebase.google.com/docs/firestore/real-time_queries_at_scale) |
| **Composite indexes per database** | **200 max without billing** (increases to 1,000 only when billing is enabled) | Per database | [Firestore Quotas — Indexes](https://firebase.google.com/docs/firestore/quotas#indexes) |
| **Single-field index overrides** | **200 max without billing** (1,000 with billing) | Per database | [Firestore Quotas — Indexes](https://firebase.google.com/docs/firestore/quotas#indexes) |
| **Max document size / API request** | **1 MiB** (`1,048,576` bytes) per document; **18 MiB** per API request; **500** field transforms/doc/commit; **128 MiB** query memory limit | Hard system limits | [Google Cloud Firestore Quotas](https://docs.cloud.google.com/firestore/quotas) |
| **Security Rules `get()`/`exists()`/`getAfter()`** | **10 calls** per single-doc/query request; **20 calls** per multi-doc read, transaction, or batched write (exceeding fails with `PERMISSION_DENIED`) | Per client request | [Firestore Quotas — Security rules](https://firebase.google.com/docs/firestore/quotas#security_rules) |
| **Managed TTL deletes, PITR, Backups, Restore, Clone** | **0 (Unavailable on Spark)** — strictly require enabling Google Cloud billing | Disabled on Spark | [Firestore Quotas — Free quota](https://firebase.google.com/docs/firestore/quotas#free-quota) |
| **Firebase Cloud Functions & Cloud Storage** | **Not applicable on Spark** — both `*.appspot.com` and `*.firebasestorage.app` buckets and Cloud Functions require Blaze | Disabled on Spark | [Firebase Pricing](https://firebase.google.com/pricing) |

> **Note on Firestore Editions**: Firebase Pricing ([firebase.google.com/pricing](https://firebase.google.com/pricing)) and Google Cloud Quotas ([docs.cloud.google.com/firestore/quotas](https://docs.cloud.google.com/firestore/quotas)) also list **Firestore Enterprise edition** (1 GiB storage, 10 GiB/month egress, 50,000 read units/day, 50,000 real-time update units/day, 40,000 write units/day). Existing Qalart v1 (`queue-alert-flutter-1234`) uses **Firestore Standard edition (Native mode)**, governed by the 50k reads / 20k writes / 20k deletes table above.

> **Architectural Implication of Zero Managed TTL on Spark**: Because Firestore Managed Deletes (TTL policies) have **no free tier and require billing enabled** ([firebase.google.com/docs/firestore/quotas#free-quota](https://firebase.google.com/docs/firestore/quotas#free-quota)), Qalart v2.0 cannot rely on Firestore TTL attributes to auto-purge completed **Tickets** or transient **Change Requests**. Every explicit `delete()` executed by an app or batch cleanup consumes 1 unit of the **20,000 deletes/day** Spark quota (and storing high-churn transient state inside compact parent/day documents or keeping ephemeral live-turn state on the Oracle VM preserves both the 1 GiB storage cap and the 20k daily write/delete quotas).

#### Additional Firestore Query Billing Nuances ([firebase.google.com/docs/firestore/pricing](https://firebase.google.com/docs/firestore/pricing))

1. **Minimum 1-read charge**: Every query (`get()`, `onSnapshot()`, or aggregation `count()`/`sum()`/`avg()`) incurs a **minimum charge of 1 document read**, even when the query returns **0 matching documents** ([Minimum charge for queries](https://firebase.google.com/docs/firestore/pricing#minimum-charge-for-queries)).
2. **Index-entry read charges**: Queries with **at most 1 range field** are **exempt** from index-entry read charges. Queries with **2 or more range fields** charge **1 extra read per batch of up to 1,000 index entries scanned**—note that `__name__` (document ID) is *always* treated as a range field even in `whereIn("__name__", ...)`, and an `orderBy` field counts as a second range field whenever another range filter exists ([Index entry reads](https://firebase.google.com/docs/firestore/pricing#index-entry-reads)).
3. **Aggregation queries (`count`, `sum`, `avg`)**: Billed at **1 document read per batch of up to 1,000 index entries scanned** (0–1,000 index entries = 1 read; 1,500 index entries = 2 reads) ([Aggregation queries](https://firebase.google.com/docs/firestore/pricing#aggregation_queries)). Favor pre-aggregated **Ledger** daily/monthly summary documents or bounded aggregations over repetitive full-history scans.
4. **Query `offset` penalty**: Skipping $K$ documents via `.offset(K)` still charges **$K$ document reads**; always paginate with query cursors (`startAfter`), which add zero extra read cost ([Managing large result sets](https://firebase.google.com/docs/firestore/pricing#large-results)).
5. **Security Rules dependent reads**: Only mobile/web client SDK requests trigger billed `exists()` / `get()` / `getAfter()` evaluations (1 read per unique dependent document fetched per request, including on listener start, result updates, client offline->online reconnect, or rules edits) ([Cloud Firestore Security Rules](https://firebase.google.com/docs/firestore/pricing#rules)). Backend `firebase-admin` calls use a Google service account and bypass Security Rules entirely.

---

#### Firebase Authentication (Google Sign-In on Spark)

| Limit / Dimension | Classic Firebase Auth (Spark) | Firebase Auth *with Identity Platform* (Spark) | Primary Source |
| :--- | :--- | :--- | :--- |
| **Google Sign-In / OAuth / Email / Anonymous cost** | **No-cost** | **No-cost up to 50,000 MAUs / month** (50 MAUs for SAML/OIDC) | [Firebase Pricing](https://firebase.google.com/pricing) |
| **Daily instrumentless active-user cap** | None documented for classic Tier 1 | **3,000 Tier 1 DAUs / day** (Google/Email/Anon); **2 Tier 2 DAUs / day** | [Firebase Auth Limits — Daily instrumentless usage limits](https://firebase.google.com/docs/auth/limits) |
| **Total stored user accounts** | **Unlimited** registered accounts; **100 million** anonymous accounts | **Unlimited** registered; **100 million** anonymous | [Firebase Auth Limits — Account limits](https://firebase.google.com/docs/auth/limits) |
| **Phone / SMS Sign-In & SMS MFA** | **Not available on Spark** (Blaze only) | **Not available on Spark** (Blaze only) | [Firebase Pricing](https://firebase.google.com/pricing); [Auth Limits](https://firebase.google.com/docs/auth/limits) |
| **New account creation rate** | **100 accounts / hour / IP address** | **100 accounts / hour / IP address** | [Firebase Auth Limits](https://firebase.google.com/docs/auth/limits) |
| **Email sending (Spark)** | Verification: **1,000/day**; Password reset: **150/day**; Email-link sign-in: **5/day** | Same Spark email limits without billing instrument | [Firebase Auth Limits — Email sending limits](https://firebase.google.com/docs/auth/limits) |
| **Identity Toolkit & Token API throughput** | **180,000 queries/min/project** (`30,000/min/user`); **18,000 token exchanges/min/project**; **500,000 `GetAccountInfo`/min** (Admin) | Same | [Firebase Auth Limits — Identity Toolkit API limits](https://firebase.google.com/docs/auth/limits) |

> **Operational Takeaway for Qalart**: Keep the project on classic Firebase Authentication (do **not** enable the optional *Identity Platform* upgrade unless SAML/MFA/blocking functions are required) so Google Sign-In for **Team** / **Caller Identity** accounts and **Ticket** holders never hits the 3,000 DAU/day instrumentless Identity Platform ceiling. On the Oracle VM, `admin.auth().verifyIdToken(idToken)` verifies JWT RS256 signatures locally in Node.js using cached Google public certificates (`checkRevoked = false` default), consuming **0 Firestore reads** and **0 per-request Identity Toolkit RPCs** after key caching ([Verify ID Tokens — Firebase Admin SDK](https://firebase.google.com/docs/auth/admin/verify-id-tokens)).

---

#### Firebase Cloud Messaging (FCM HTTP v1 on Spark)

| Quota / Parameter | Hard Limit / Behavior | Error When Exceeded | Primary Source |
| :--- | :--- | :--- | :--- |
| **Plan cost & total message volume** | **No-cost (100% free)** on Spark & Blaze; **unlimited total monthly/daily messages** | N/A | [Firebase Pricing](https://firebase.google.com/pricing) |
| **Project downstream HTTP v1 send rate** | **600,000 messages / minute** per Firebase project (counts individual messages + `400–499` client errors excluding `429`; rolling 1-min window) | HTTP `429 RESOURCE_EXHAUSTED` (`QUOTA_EXCEEDED`) | [FCM Throttling and Quotas](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas) |
| **Single-device rate (Android)** | **240 messages / minute** and **5,000 messages / hour** to one Android registration token / FID | HTTP `429 RESOURCE_EXHAUSTED` (`QUOTA_EXCEEDED`: `"Device quota exceeded."`) | [FCM Throttling and Quotas — Maximum message rate to a single device](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas#maximum-message-rate-to-a-single-device) |
| **Collapsible message burst throttle** | **Burst of 20 collapsible messages** per app per device, refilling at **1 message every 3 minutes** | Delayed / throttled delivery by FCM to preserve battery | [FCM Throttling and Quotas](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas) |
| **Topic subscription management** | **3,000 QPS** per project (add/remove subscriptions) | HTTP `429 RESOURCE_EXHAUSTED` (`QUOTA_EXCEEDED`) | [FCM Throttling and Quotas](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas) |
| **Maximum message payload size** | **4,096 bytes (4 KiB)** for direct `data` / `notification` payloads; **2,048 bytes (2 KiB)** for topic messages | HTTP `400 INVALID_ARGUMENT` (`messaging/invalid-payload` / size exceeded) | [FCM Customize Messages](https://firebase.google.com/docs/cloud-messaging/customize-messages/set-message-type); [FCM REST v1 `projects.messages`](https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages) |
| **`firebase-admin` batch methods (`sendEach` / `sendEachForMulticast`)** | **500 messages / tokens (or FIDs) max** per call; multiplexed as individual HTTP v1 `POST` requests over HTTP/2 (`15,000 ms` timeout) | `FirebaseMessagingError` if `> 500`; per-item `SendResponse` status inside `BatchResponse` | [FCM Send Messages — Admin SDK](https://firebase.google.com/docs/cloud-messaging/send/admin-sdk); [`firebase-admin-node` `messaging-api-request-internal.ts`](https://github.com/firebase/firebase-admin-node/blob/master/src/messaging/messaging-api-request-internal.ts) |

> **Critical Android Turn-Alert Implication**: Because FCM limits **collapsible** messages (`collapse_key` / Android notification `tag` collapse) to a 20-message burst with a **1-per-3-minute refill** ([firebase.google.com/docs/cloud-messaging/throttling-and-quotas](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas)), Qalart's turn-call and "recall guest" pushes **must be sent as non-collapsible, high-priority Android `data` messages** (`android: { priority: 'high' }`, omitting `collapseKey`) so repeated counter recalls during busy service are never silently held back for 3 minutes.

---

### 1.2 How Firestore Bills Backend `onSnapshot` & `collectionGroup` Listeners

To verify backend Node.js listener behavior with zero ambiguity, we cross-checked the official Firestore Billing specification ([Listening to query results](https://firebase.google.com/docs/firestore/pricing#listen-to-query-results) and [Real-time queries at scale](https://firebase.google.com/docs/firestore/real-time_queries_at_scale)) directly against the official `@google-cloud/firestore` Node.js SDK source code used by `firebase-admin` ([`googleapis/nodejs-firestore` `dev/src/watch.ts`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts) and [`dev/src/backoff.ts`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/backoff.ts)).

#### Crucial Distinction: Mobile/Web SDK vs. Node.js Admin SDK (`@google-cloud/firestore`)

Firestore's billing documentation states ([firebase.google.com/docs/firestore/pricing#listen-to-query-results](https://firebase.google.com/docs/firestore/pricing#listen-to-query-results)):
- **Each time a document is added to or updated in the result set**: Charged **1 document read**.
- **Each time a document is removed from the result set because the document changed** (e.g., `status` changed from `'waiting'` to `'served'` so it exits a `where('status', '==', 'waiting')` query): Charged **1 document read**.
- **When a document is deleted (`delete()`)**: Charged **0 document reads** for listener removal.
- **Disconnection rule**: If offline persistence is enabled (mobile/web) and a listener is disconnected for **<= 30 minutes**, reconnecting resumes via token and bills only missed deltas; if disconnected for **> 30 minutes**, or if **offline persistence is disabled**, reconnecting charges for all documents and index entries read **as if issuing a brand-new query**.

In **`firebase-admin` (`@google-cloud/firestore`) on Node.js**, there is **no disk-backed offline persistence cache**, *but* an active `Watch` instance maintains an **in-memory** `this.resumeToken: Uint8Array | undefined` alongside an in-memory red-black tree (`this.docTree`) and `this.docMap` ([`watch.ts:173-204`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts#L173-L204)):

| Backend `onSnapshot` Lifecycle Event | What `@google-cloud/firestore` (`watch.ts`) Sends | Exact Firestore Read Charge | Primary Source |
| :--- | :--- | :--- | :--- |
| **1. Initial listener start** (`onSnapshot` called on boot) | Opens gRPC `Listen` stream with `resumeToken = undefined`. Firestore runs an initial bootstrap ("polling query") and streams all $N$ matching docs. | **$\max(1, N)$ document reads** (+ index-entry read batches if $\ge 2$ range fields) | [Firestore Billing](https://firebase.google.com/docs/firestore/pricing#listen-to-query-results); [Real-time queries at scale](https://firebase.google.com/docs/firestore/real-time_queries_at_scale); [`watch.ts:487`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts#L487) |
| **2. Connected & completely idle > 30 minutes** (e.g., overnight, zero writes) | Backend sends a `TargetChange` (`NO_CHANGE`) with updated `readTime` and a fresh `resumeToken` roughly **every 30 seconds** (`watch.ts:52-56, 539-546`). `Watch` updates `this.resumeToken` in RAM (`watch.ts:668`) without firing `onNext`. When gRPC periodically cycles the stream (~60 min) or hits the `120s` `WATCH_IDLE_TIMEOUT_MS` watchdog, `initStream()` immediately reconnects passing that fresh (<30s-old) `this.resumeToken`. | **0 document reads** (open connections are never billed for time; fresh `resumeToken` resumes stream seamlessly) | [Real-time queries at scale — Favor long-lived listeners](https://firebase.google.com/docs/firestore/real-time_queries_at_scale#favor_long-lived_listeners); [`watch.ts:52-56, 440-496, 539-546, 668`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts#L52-L56) |
| **3. Transient network blip <= 30 minutes** (Node.js process stays alive) | `maybeReopenStream()` reconnects with exponential backoff passing the in-memory `this.resumeToken`. Server sends only delta changes since `resumeToken`. | **1 read per changed/added/filter-exited document during the outage** (0 reads if nothing changed) | [Firestore Billing](https://firebase.google.com/docs/firestore/pricing#listen-to-query-results); [`watch.ts:410-427, 487`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts#L410-L427) |
| **4. Network outage > 30 minutes, server `RESET`, or `ExistenceFilter` mismatch** | Server rejects stale `resumeToken` / emits `TargetChangeType.RESET` (`watch.ts:559-561`) or `proto.filter.count !== currentSize()` (`watch.ts:610-616`). `resetDocs()` wipes `this.resumeToken = undefined` and re-queries from scratch. | **$\max(1, N)$ document reads** (full re-query of entire matching dataset) | [Firestore Billing](https://firebase.google.com/docs/firestore/pricing#listen-to-query-results); [`watch.ts:384-399, 559-561, 610-616`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts#L384-L399) |
| **5. Node.js process restart** (`systemctl restart`, deploy, OOM kill, reboot) | New process has no disk persistence; `this.resumeToken` starts `undefined`. | **$\max(1, N)$ document reads** on **every single restart** | [`watch.ts:173`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts#L173) |

#### Why Backend `db.collectionGroup('entries').onSnapshot(...)` Is Dangerous on Spark

1. **Cross-tenant restart amplification**: A `collectionGroup('entries')` listener spans every `entries` subcollection across every **Team** in the project (and requires a collection-group index for any `where`/`orderBy` filter). If unfiltered—or if completed/stale **Tickets** remain matching—every deploy, `dnf` reboot, or crash loop re-reads all $N$ matching documents across all shops. For example, 2,500 matching documents $\times$ 20 crash-loop restarts consumes **50,000 reads (100% of Spark's daily quota)** in minutes.
2. **Double-read churn on filtered `collectionGroup` listeners**: Even with a narrow filter like `db.collectionGroup('entries').where('notifyPending', '==', true)`, Firestore bills **1 read** when a **Ticket** enters the filter (`notifyPending: true`) **plus 1 read** when the backend clears `notifyPending: false` (because the document changed and was *removed* from the query result set, per [Listening to query results](https://firebase.google.com/docs/firestore/pricing#listen-to-query-results)), *plus* **1 write** to clear the flag—costing **2 Firestore reads + 1 extra write per turn alert** on top of the counter's original write!
3. **Changelog fan-out penalty**: Firestore's architecture guide explicitly warns against attaching a single global snapshot listener across a high-churn collection/collection-group when shards split across multiple changelog servers ([Use efficient listeners](https://firebase.google.com/docs/firestore/real-time_queries_at_scale#use_efficient_listeners)).
4. **Superior Spark Pattern**: Have the **Caller Identity** device write the **Ticket** state transition to Firestore (for UI sync) and send a **direct, Firebase-ID-token-authenticated HTTP `POST` to the Oracle VM** to trigger FCM HTTP v1 + SSE fan-out immediately. Backend Firestore listener cost drops to **0 reads/day** and **0 flag-clearing writes/day**.

---

### 1.3 Exact Error Behavior When Spark Reaches 100% Daily Quota

1. **Hard Block Until Midnight Pacific Time (Zero Billing Overage)**:
   - On the Spark plan (no Cloud Billing account linked), crossing 100% of a resource quota blocks further operations in that quota bucket until quotas reset around **midnight Pacific Time (`America/Los_Angeles`)** ([Firestore Quotas](https://firebase.google.com/docs/firestore/quotas#free-quota); [Google Cloud Firestore Quotas](https://docs.cloud.google.com/firestore/quotas)).
2. **Exact Error Code Returned**:
   - **gRPC**: Status code **`8` (`Status.RESOURCE_EXHAUSTED`)**, message typically `"Quota exceeded."`.
   - **REST / HTTP**: Status code **`429 Too Many Requests`** with `"status": "RESOURCE_EXHAUSTED"`.
3. **Independent Operation Buckets**:
   - Daily reads (`50,000`), writes (`20,000`), and deletes (`20,000`) are tracked separately. If **50,000 reads/day** is exhausted first:
     - All read RPCs (`get`, `onSnapshot` / `Listen`, `count`/`sum`/`avg`, and reads inside `runTransaction`) immediately fail with `RESOURCE_EXHAUSTED` (`code: 8`).
     - Non-transactional blind writes (`docRef.set(...)`, `docRef.update(...)`) and `delete()` continue to succeed until the 20,000 writes/day or 20,000 deletes/day ceiling is also reached.
   - Conversely, if **20,000 writes/day** or **1 GiB stored data** is exhausted, writes fail with `RESOURCE_EXHAUSTED` while reads continue working up to 50,000/day.
4. **Critical `firebase-admin` Backend `onSnapshot` Failure Mode (`watch.ts` + `backoff.ts`)**:
   - In [`dev/src/watch.ts:852-875`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts#L852-L875), `Watch.isPermanentWatchError()` explicitly lists `Status.RESOURCE_EXHAUSTED` as **non-permanent (`return false`)**.
   - In [`dev/src/watch.ts:410-424`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts#L410-L424), `maybeReopenStream()` responds to `RESOURCE_EXHAUSTED` by calling `this.backoff.resetToMax()`, which sets the retry base delay to `DEFAULT_BACKOFF_MAX_DELAY_MS = 60,000 ms` with `DEFAULT_JITTER_FACTOR = 1.0` ($\pm 50\%$, i.e., **30–90 seconds per retry**, [`dev/src/backoff.ts:45-56, 240-242`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/backoff.ts#L45-L56)).
   - **However**, `ExponentialBackoff.backoffAndWait()` enforces **`MAX_RETRY_ATTEMPTS = 10`** ([`dev/src/backoff.ts:62, 256-259`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/backoff.ts#L62)) and only resets `_retryCount = 0` when the server delivers a valid `resumeToken` ([`watch.ts:569-572`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts#L569-L572)).
   - **Result**: Roughly **10 minutes** after Spark hits 100% read quota (11 consecutive `RESOURCE_EXHAUSTED` stream attempts), `backoffAndWait()` rejects with `Error('Exceeded maximum number of retries allowed.')`, triggering `this.closeStream(err)` ([`watch.ts:527-529`](https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts#L527-L529)), firing the application's `onError` callback once, and **permanently shutting down the listener (`this.isActive = false`)**. Without custom recovery timers, a backend `onSnapshot` service stays dead even after quota resets at midnight Pacific Time.

---

## Part 2 — 1 GB RAM Rocky Linux 9.6 Oracle VM Memory Budget

### 2.1 Base Hardware, Rocky Linux 9.6 OS, `Nginx` & Node.js 20 Baseline RSS

#### Oracle Cloud `VM.Standard.E2.1.Micro` Envelope
Per Oracle Cloud Infrastructure Always Free documentation ([docs.oracle.com — Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)):
- **CPU**: `1/8` of an AMD EPYC OCPU with CPU bursting (exposed to Linux as 1 physical core / 2 SMT hardware threads), **1 GB physical RAM**, **up to 50 Mbps** public internet egress/ingress (up to 480 Mbps internal VCN), and a **50 GB Block Volume boot disk** (out of 200 GB Always Free Block Volume storage).
- **Idle instance reclamation warning**: OCI may reclaim Always Free `E2.1.Micro` instances if both 95th-percentile CPU utilization and network utilization remain `< 20%` over a 7-day window (note: memory `< 20%` reclamation applies to Ampere `A1` shapes only) ([OCI Always Free — Reclamation of Idle Compute Instances](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)).
- **Usable `MemTotal`**: Rocky Linux 9 (derived from RHEL 9, where standard installer minimum RAM is 1.5–2 GiB; [Rocky Linux 9.6 Release Notes](https://docs.rockylinux.org/9/release_notes/9_6/)) boots cleanly from minimal cloud images on 1 GiB (`1,024 MiB`), but BIOS/UEFI + reserved kernel crash/static memory leaves **`MemTotal ≈ 960–984 MiB`** in `/proc/meminfo`. Rocky Linux 9 mounts the unified **cgroups v2** hierarchy (`/sys/fs/cgroup`) by default under `systemd`.

#### Baseline Physical RAM Breakdown on 1 GB (`~972 MiB` `MemTotal`)

| Layer / Component | Realistic Resident RAM (RSS) | Tuning / Primary-Source Notes |
| :--- | :--- | :--- |
| **Linux 5.14 (el9) kernel slab, page tables & network `sk_buff` pools** | **~95 – 130 MiB** | Unswappable kernel memory (`Slab` + `KernelStack` + `PageTables`). |
| **Rocky Linux 9.6 minimal `systemd` + core OS daemons** (`systemd`, `journald`, `dbus-broker`, `sshd`, `NetworkManager`, `chronyd`, `auditd`) | **~85 – 115 MiB** | Cap `systemd-journald` (`RuntimeMaxUse=16M` in `/etc/systemd/journald.conf`). Disable `oracle-cloud-agent` (`snapd`/Go daemons) if present, as it alone can consume ~80–150 MiB on OCI images. |
| **`Nginx` reverse proxy + TLS termination** (`worker_processes 1;`) | **~10 – 18 MiB** | Master + 1 `epoll` worker + OpenSSL cert context ([NGINX Proxy Module](https://nginx.org/en/docs/http/ngx_http_proxy_module.html); [NGINX SSL Module](https://nginx.org/en/docs/http/ngx_http_ssl_module.html)). |
| **Kernel `min_free_kbytes` & page-cache safety cushion** | **~65 – 85 MiB** | Prevents direct-reclaim stalls during TCP bursts and disk writes. |
| **Subtotal Reserved Outside Node.js** | **~255 – 348 MiB** | **Leaves ~624 – 717 MiB absolute physical RAM before swap/OOM.** |
| **Node.js 20 bare HTTP server baseline** | **~35 – 45 MiB** | V8 Isolate, executable/shared `.so` mappings, OpenSSL, ICU, 4 default `libuv` threads ([Node.js 20 `process.memoryUsage()`](https://nodejs.org/docs/latest-v20.x/api/process.html#processmemoryusage)). |
| **`+ firebase-admin` (`auth` + `messaging` HTTP/2 only)** | **+15 – 25 MiB** (Total **~55 – 70 MiB**) | Uses `AuthorizedHttp2Client` REST/HTTP2 (`firebase-admin/auth`, `firebase-admin/messaging`) without loading gRPC or Firestore protos ([`messaging-api-request-internal.ts`](https://github.com/firebase/firebase-admin-node/blob/master/src/messaging/messaging-api-request-internal.ts)). |
| **`+ @google-cloud/firestore` (`@grpc/grpc-js` + `protobufjs`)** | **+40 – 65 MiB** (Total **~90 – 125 MiB**) | Compiles Firestore v1 protobuf descriptors and opens gRPC HTTP/2 TLS subchannels. Only load if the Oracle VM directly reads/writes Firestore! |
| **`+ sharp` (`libvips` prebuilt `.so` loaded, `sharp.cache(false)`)** | **+12 – 20 MiB** idle | Shared library code pages + GObject type init (`vips_init("sharp")` in [`sharp/src/sharp.cc:19-21`](https://github.com/lovell/sharp/blob/main/src/sharp.cc#L19-L21)). |

#### The Node.js 20 Default V8 Heap Trap on 1 GB RAM

In Node.js 20's V8 engine ([`nodejs/node` `v20.x` `deps/v8/src/heap/heap.cc:333-348`](https://github.com/nodejs/node/blob/v20.x/deps/v8/src/heap/heap.cc#L333-L348) and [`deps/v8/src/heap/heap.h`](https://github.com/nodejs/node/blob/v20.x/deps/v8/src/heap/heap.h)), V8 computes its default Old Generation heap ceiling from host physical RAM when `--max-old-space-size` is omitted:

$$\text{old\_generation} = \frac{\text{physical\_memory}}{\text{kPhysicalMemoryToOldGenerationRatio}} \times \text{kHeapLimitMultiplier} = \frac{\text{physical\_memory}}{4} \times 2 = 0.5 \times \text{physical\_memory}$$

On a 64-bit 1 GB VM (`kSystemPointerSize = 8`, `kHeapLimitMultiplier = 2`), **every untuned Node.js 20 process defaults its V8 Old Generation limit to ~`480–512 MiB`**. Worse, per [Node.js 20 CLI `--max-old-space-size`](https://nodejs.org/docs/latest-v20.x/api/cli.html#--max-old-space-sizesize-in-megabytes), `--max-old-space-size` **only caps V8's old generation managed JS heap**—it does **not** cap:
- V8 Young Generation (`3 × semi_space`, up to 12–48 MiB) or Code/Read-Only spaces,
- Node.js `Buffer` / `ArrayBuffer` backing stores (`arrayBuffers` / `external` in `process.memoryUsage()`),
- `@grpc/grpc-js` / OpenSSL native TLS buffers, or
- `sharp` / `libvips` / `libwebp` native C/C++ heap allocations!

Therefore, explicitly setting **`--max-old-space-size=256`** is mandatory on a 1 GB VM so V8 performs mark-compact GC well before JS + native C++ memory approaches the cgroup limit.

---

### 2.2 `sharp` (`libvips` + `libwebp`) Memory Spikes for `1200x1200` WebP (Up to 12 MiB Input)

#### Exact Pipeline Memory Anatomy (`libvips` + `webpsave.c`)

1. **Streaming Region Pipeline (`libvips`)**:
   - Per [`libvips` — How it works](https://www.libvips.org/API/current/how-it-works.html), `libvips` evaluates pipelines on demand using small rectangular `VipsRegion` tiles rather than materializing full-resolution intermediate images in RAM.
   - When `sharp(input).resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })` runs with default `sequentialRead: true` ([`sharp` Constructor](https://sharp.pixelplumbing.com/api-constructor/)) and default `fastShrinkOnLoad: true` ([`sharp` Resizing](https://sharp.pixelplumbing.com/api-resize/)), **baseline JPEG and WebP inputs** perform DCT/block shrink-on-load during decompression (`~2×` target dimension, followed by Lanczos3 kernel reduction), needing only **~4–10 MiB** of rolling scanline buffers even for a 12 MiB high-resolution baseline camera JPEG.
2. **Non-Streamable Input Hazard (Progressive JPEG, Interlaced PNG, Decompression Bombs)**:
   - Multi-pass formats—specifically **progressive JPEGs** (common on modern phones) and **interlaced (Adam7) PNGs**—cannot decode single-pass scanlines; `libjpeg` / `libpng` must allocate a full-frame coefficient or pixel array in native C memory before `libvips` can pull resized strips:
     - **12 MP (`4000 × 3000`) progressive JPEG / RGBA PNG**: **~36 – 48 MiB** transient decode buffer.
     - **25 MP (`5000 × 5000`) progressive JPEG / RGBA PNG**: **~75 – 100 MiB** transient decode buffer.
     - **Default `limitInputPixels` danger**: `sharp` defaults `limitInputPixels` to **`268,402,689`** (`0x3FFF × 0x3FFF` $\approx$ **268 MP**, [`sharp` Constructor](https://sharp.pixelplumbing.com/api-constructor/)). A crafted 12 MiB interlaced PNG at $16000 \times 16000$ would attempt a **~1 GiB** allocation and immediately trigger OOM! Setting **`limitInputPixels: 25_000_000`** (25 MP, e.g., $6000 \times 4166$) and **`animated: false, pages: 1`** (preventing multi-frame "toilet-roll" vertical frame stacking) caps worst-case progressive decode memory to **<= ~100 MiB**.
3. **Why WebP Encoding Always Allocates a Full Output Frame (`webpsave.c`)**:
   - Unlike `libjpeg`/`libpng` row writers, **`libwebp`'s `WebPEncode()` cannot encode strip-by-strip**.
   - Verified directly in [`libvips/libvips` `libvips/foreign/webpsave.c:352-395, 726-736`](https://github.com/libvips/libvips/blob/master/libvips/foreign/webpsave.c#L726-L736): `vips_foreign_save_webp_build()` allocates a contiguous uncompressed output buffer `webp->frame_bytes = g_try_malloc(Bands * Xsize * page_height)` (`1200 × 1200 × 4 = 5,760,000` bytes = **5.49 MiB** RGBA, or **4.12 MiB** RGB), accumulates strips via `vips_foreign_save_webp_sink_disc()`, and then imports it into `WebPPicture` + `WebPMemoryWriter` (`WebPEncode()`).
   - Together with `libwebp`'s YUV420/alpha planes (`~2.2–3.6 MiB`) and VP8 macroblock/RD-optimization buffers (at default `quality: 80, effort: 4, lossless: false`, [`sharp` Output `webp()`](https://sharp.pixelplumbing.com/api-output/#webp)), the WebP output stage requires **~16–25 MiB** of transient C memory (avoid `lossless: true` / `nearLossless: true`, which switch `libwebp` to VP8L ARGB hash/LZ77 buffers and raise output memory to **~28–40 MiB**).
4. **Input Upload Buffering (`12 MiB` HTTP Body)**:
   - Configure `Nginx` with `client_max_body_size 12m;` and stream or write multipart uploads to a temporary file (e.g., `/tmp`, `tmpfs` or disk) rather than holding multiple `12 MiB` `Buffer` copies simultaneously in V8 `arrayBuffers`.
   - **Single-flight `sharp` spike summary**:
     - **Typical 12 MiB baseline JPEG/WebP -> `1200x1200` lossy WebP**: **+22 – 38 MiB** native spike (or **+34 – 50 MiB** if input is passed as an in-memory 12 MiB `Buffer`).
     - **Worst-case 12 MiB 25 MP progressive JPEG / interlaced PNG -> `1200x1200` lossy WebP**: **+95 – 130 MiB** native spike.

#### Exact Effect of `sharp.cache(false)`, `sharp.concurrency(1)`, `MALLOC_ARENA_MAX=2` & `jemalloc`

| Knob / Setting | Exact Mechanism (Verified in Primary Docs & C++ Source) | Quantified Impact on 1 GB Rocky Linux 9.6 | Primary Source |
| :--- | :--- | :--- | :--- |
| **`sharp.cache(false)`** | Calls `vips_cache_set_max_mem(0)`, `vips_cache_set_max_files(0)`, `vips_cache_set_max(0)` ([`sharp/src/utilities.cc:22-33`](https://github.com/lovell/sharp/blob/main/src/utilities.cc#L22-L33)), disabling libvips' default **`50 MB` / `100 items` / `20 files`** operation cache. | Eliminates up to **50 MiB** of permanently retained native cache memory that yields zero hit-rate benefit on unique user **Catalog** uploads. | [`sharp` Global properties — `cache`](https://sharp.pixelplumbing.com/api-utility/#cache); [`utilities.cc:22-33`](https://github.com/lovell/sharp/blob/main/src/utilities.cc#L22-L33) |
| **`sharp.concurrency(1)`** | Calls `vips_concurrency_set(1)` ([`utilities.cc:60-66`](https://github.com/lovell/sharp/blob/main/src/utilities.cc#L60-L66)), limiting glib's `libvips` worker pool to **1 thread per image**. **Subtle trap**: `sharp` defaults to `1` on glibc Linux *only* when neither `jemalloc` (`mallctl` weak symbol, `utilities.cc:257-264`) nor `MALLOC_ARENA_MAX` is present! Setting `MALLOC_ARENA_MAX=2` or `jemalloc` causes `sharp` to raise default concurrency back to `vCPUs` (`2`) unless `sharp.concurrency(1)` is *explicitly* called in JS! | Prevents multi-thread tile duplication and halves per-image glib worker thread stacks/arenas. **Must be called explicitly even when `MALLOC_ARENA_MAX=2` or `jemalloc` is enabled.** | [`sharp` Performance](https://sharp.pixelplumbing.com/performance/); [`sharp` `concurrency`](https://sharp.pixelplumbing.com/api-utility/#concurrency); [`utilities.cc:257-264`](https://github.com/lovell/sharp/blob/main/src/utilities.cc#L257-L264) |
| **1-Permit Application Semaphore + `UV_THREADPOOL_SIZE=2`** | `sharp.concurrency(1)` only limits threads *per image*; Node's `libuv` pool (`UV_THREADPOOL_SIZE`, default `4`) controls how many images `sharp` processes *in parallel* ([`sharp` Performance](https://sharp.pixelplumbing.com/performance/)). Without an app semaphore, 4 simultaneous uploads run 4 `sharp` pipelines concurrently (`4 × 120 MiB = 480 MiB` spike!). | Serializing `sharp` through a **1-permit async mutex/queue** caps peak image RAM strictly to **1× single-image spike** (`<= 130 MiB` worst-case) instead of `4×`. | [`sharp` Performance — Parallelism and concurrency](https://sharp.pixelplumbing.com/performance/#parallelism-and-concurrency) |
| **`MALLOC_ARENA_MAX=2`** (`GLIBC_TUNABLES=glibc.malloc.arena_max=2`) | Caps GNU `glibc` `ptmalloc2` to **2 memory arenas** regardless of CPU core/thread count (default `arena_test` is `8` on 64-bit, each non-main arena reserving a 64 MiB virtual `mmap` heap where allocations below the dynamic `128 KB` `mmap_threshold` cannot be returned to Linux unless the *top-most* chunk exceeds `trim_threshold`). | Prevents multi-arena heap sprawl across `libuv`, `glib`, and `gRPC` threads, cutting steady-state post-upload RSS bloat from ~250–400+ MiB down by **~60–150 MiB**. | [`sharp` Performance](https://sharp.pixelplumbing.com/performance/); [GNU C Library Manual — 39.3 Memory Allocation Tunables](https://sourceware.org/glibc/manual/latest/html_node/Memory-Allocation-Tunables.html) |
| **`jemalloc` (`LD_PRELOAD=/usr/lib64/libjemalloc.so.2`)** | Official primary recommendation in [`sharp` Installation — Linux memory allocator](https://sharp.pixelplumbing.com/install/#linux-memory-allocator). Replaces glibc `ptmalloc2` with `jemalloc` (installable on Rocky Linux 9 via EPEL `jemalloc`), which uses size-classed slabs and time-based dirty/muzzy page decay (`madvise(MADV_DONTNEED)`). | Eliminates glibc's "top-of-heap" fragmentation ratchet so transient 50–130 MiB `libvips` buffers actually decay back to the OS within seconds after an upload finishes. | [`sharp` Installation — Linux memory allocator](https://sharp.pixelplumbing.com/install/#linux-memory-allocator) |

---

### 2.3 Single Unified Node.js 20 Process vs. Multiple Separate `systemd` Processes

Comparing **Option A (Unified Single Node.js 20 Process: WebP Image API + Stateless FCM Turn Dispatch + Active-Ticket SSE + Throttled Streaming CSV Worker)** against **Option B (Two Separate `systemd` Processes: `foodq-image-api` + `foodq-notifier`)**:

| Memory Component | Option A: 1 Unified Node.js 20 Process | Option B: 2 Separate Node.js 20 Processes | RAM Saved by Option A |
| :--- | :--- | :--- | :--- |
| **Node.js 20 binary, V8 Isolate, Code/RO spaces, OpenSSL/ICU private dirty pages** | 1× (~38 – 45 MiB) | 2× (~76 – 90 MiB) | **~38 – 45 MiB** |
| **`libuv` worker threads + thread stacks** | 2 threads (`UV_THREADPOOL_SIZE=2`, ~16 MiB virt / ~2 MiB RSS) | 8 threads (2 × default 4, ~64 MiB virt / ~6–8 MiB RSS) | **~4 – 6 MiB** |
| **`firebase-admin` + HTTP/2 TLS client (`auth` + `messaging`)** *(or `+ @google-cloud/firestore` gRPC if loaded in both)* | 1×: **+18 – 25 MiB** (Auth+FCM only) *or* **+55 – 80 MiB** (with Firestore gRPC) | 2×: **+36 – 50 MiB** (Auth+FCM in both) *or* **+110 – 160 MiB** (if both load Firestore gRPC) | **~18 – 80 MiB** |
| **`sharp` / `libvips` (`cache(false)`, `concurrency(1)`)** | 1× (~15 MiB idle, +25–130 MiB transient 1-flight spike) | 1× in `image-api` (~15 MiB idle, +25–130 MiB spike) | 0 MiB |
| **500 concurrent SSE connections + streaming CSV batch (`16 KiB` `highWaterMark`)** | ~10 – 16 MiB | ~10 – 16 MiB (in `notifier`) | 0 MiB |
| **Total Steady-State Idle/Active RSS** | **~85 – 105 MiB** (Auth+FCM only) / **~125 – 155 MiB** (with Firestore) | **~145 – 180 MiB** (Auth+FCM) / **~200 – 275 MiB** (with Firestore) | **Saves ~60 – 120 MiB baseline RSS** |
| **Total Peak RSS During Worst-Case 12 MiB Progressive Image + 500 SSE + CSV Stream** | **~215 – 285 MiB** | **~275 – 405 MiB** (plus fragmented per-unit `MemoryMax` pools) | **Saves ~60 – 120 MiB peak RSS** |

#### Architectural Verdict: Single Unified Node.js 20 `systemd` Process
On a 1 GB RAM VM (~620–680 MiB total safe user-space budget), **Option A (one unified Node.js 20 process)** is decisively better:
1. **Recovers ~60–120 MiB of permanently pinned baseline RSS** (~10–19% of the VM's entire usable application RAM) by paying the V8 Isolate and `firebase-admin` tax only once.
2. **Unified `MemoryHigh` / `MemoryMax` headroom**: Instead of partitioning 520 MiB across two rigid cgroup ceilings (e.g., `300M` + `220M`, where either service can OOM independently while the other sits idle), the single process enjoys a full **`MemoryHigh=420M` / `MemoryMax=520M`** envelope—leaving >150–230 MiB of headroom above worst-case `sharp` spikes.
3. **Zero event-loop starvation when properly structured**:
   - `sharp` pixel decoding, Lanczos3 resizing, and `WebPEncode` execute entirely on **off-main-thread `libuv` C++ worker threads** ([`sharp` Performance](https://sharp.pixelplumbing.com/performance/)), leaving the main JS event loop completely free to flush SSE `:ping` frames and HTTP/2 FCM dispatches in sub-millisecond latency.
   - CSV imports/exports must use Node.js `stream.pipeline()` ([Node.js 20 Streams — `highWaterMark` default `16384` bytes / 16 KiB](https://nodejs.org/docs/latest-v20.x/api/stream.html)) with chunked/throttled row processing (`setImmediate` yield every N rows) rather than `fs.readFile` / full-string `.split('\n')`, bounding CSV worker memory to **< 5 MiB**.

---

### 2.4 Per-Connection Memory Cost of Open HTTP SSE Streams (50–500 Waiting Tickets)

In Qalart's topology, **Guests** / **Tickets** hold an HTTPS `text/event-stream` connection to `Nginx`, which terminates TLS and proxies over loopback HTTP/1.1 (`http://127.0.0.1:PORT`) with `proxy_buffering off;` to Node.js 20:

1. **`Nginx` Reverse Proxy Layer (`worker_processes 1;`)**:
   - Per [`ngx_http_proxy_module`](https://nginx.org/en/docs/http/ngx_http_proxy_module.html), setting **`proxy_buffering off;`** disables allocation of the multi-page `proxy_buffers` body pool (`8 × 4k/8k`), retaining only the single one-page `proxy_buffer_size` (`4 KiB` on x86_64 Linux) for upstream headers/synchronous pass-through plus `Nginx` connection state and TLS session state (**~10–24 KiB per active HTTPS SSE client**; note [`ssl_buffer_size`](https://nginx.org/en/docs/http/ngx_http_ssl_module.html#ssl_buffer_size) defaults to `16k` during active record encryption and can be tuned to `ssl_buffer_size 4k;` on SSE/API virtual hosts to minimize per-write TLS latency and buffer footprint).
2. **Linux Kernel TCP Sockets**:
   - 1 WAN TCP socket (client $\leftrightarrow$ `Nginx`) + 1 loopback TCP socket (`Nginx` $\leftrightarrow$ Node.js). When idle/drained between heartbeats, kernel `struct sock` + `sk_buff` overhead is **~8–16 KiB** per connection pair.
3. **Node.js 20 `http.Server` Layer**:
   - Each open SSE request retains 1 `net.Socket`, 1 `http.IncomingMessage`, 1 `http.ServerResponse` (`stream.Writable` with default `highWaterMark: 16384` bytes = **16 KiB**; [Node.js 20 Streams](https://nodejs.org/docs/latest-v20.x/api/stream.html)), and a small `Set<ServerResponse>` reference keyed by queue/**Ticket**.
   - When the client drains events promptly, Node's internal writable queue is empty (**~12–25 KiB** V8 heap + C++ `uv_tcp_t` handle per open connection). Even if a stalled cellular client backs up to `highWaterMark`, buffered chunks add only `16 KiB` before `res.write()` returns `false`.

#### Full-Stack SSE Memory Budget Table

| Concurrent Active SSE Waiting Tickets | Node.js 20 RSS Delta (`~12–25 KiB`/conn) | `Nginx` + Kernel Socket Delta (`~18–40 KiB`/conn) | Total Full-Stack RAM (Idle / Normal) | Worst-Case Stalled Network (`+16 KiB` `highWaterMark` on 100% of clients) |
| :--- | :--- | :--- | :--- | :--- |
| **50 concurrent Tickets** | **~0.6 – 1.3 MiB** | **~0.9 – 2.0 MiB** | **~1.5 – 3.3 MiB** | **~2.3 – 4.1 MiB** |
| **150 concurrent Tickets** | **~1.8 – 3.8 MiB** | **~2.7 – 6.0 MiB** | **~4.5 – 9.8 MiB** | **~6.9 – 12.2 MiB** |
| **500 concurrent Tickets** | **~6.0 – 12.5 MiB** | **~9.0 – 20.0 MiB** | **~15.0 – 32.5 MiB** | **~23.0 – 40.5 MiB** |

#### Four Mandatory SSE Leak & File-Descriptor Guardrails
1. **Single Shared Heartbeat Timer**: Use **one global `setInterval` (every 25s)** iterating over active `ServerResponse` objects to write `:ping\n\n`, rather than allocating 500 separate `setInterval` timer closures.
2. **Slow-Consumer Eviction (`highWaterMark` Backpressure Protection)**: Before writing to an SSE `res`, check `if (res.writableLength > 65536) { res.destroy(); return; }` (4× the 16 KiB `highWaterMark`) so a dead/half-open mobile TCP socket can never accumulate unbounded V8 heap chunks before TCP keepalive expires.
3. **Deterministic `req.on('close')` Cleanup**: Remove `res` from the in-memory `Map` immediately on `req.on('close')` so V8 Young/Old GC reclaims the `ServerResponse` closure.
4. **File Descriptor Ceilings**: 500 concurrent SSE connections consume ~1,000 FDs in `Nginx` (downstream + upstream) and ~500 FDs in Node.js. Set `worker_connections 2048;` (and `worker_rlimit_nofile 8192;`) in `nginx.conf`, plus `LimitNOFILE=65535` in the Node.js `systemd` unit.

---

### 2.5 `systemd` Resource Controls, Node CLI Flags & Rocky Linux 9.6 Swapfile Guardrails

Per [`systemd.resource-control(5)`](https://www.freedesktop.org/software/systemd/man/latest/systemd.resource-control.html) and [Linux Kernel cgroup-v2 Documentation](https://www.kernel.org/doc/html/latest/admin-guide/cgroup-v2.html):
- **`MemoryHigh=420M`** (maps to cgroup v2 `memory.high`): *"Specify the throttling limit on memory usage of the executed processes in this unit. Memory usage may go above the limit if unavoidable, but the processes are heavily slowed down and memory is taken away aggressively in such cases. This is the main mechanism to control memory usage of a unit."*
- **`MemoryMax=520M`** (maps to cgroup v2 `memory.max`): *"Specify the absolute limit on memory usage of the executed processes in this unit. If memory usage cannot be contained under the limit, out-of-memory killer is invoked inside the unit. It is recommended to use `MemoryHigh=` as the main control mechanism and use `MemoryMax=` as the last line of defense."*
- **`MemorySwapMax=256M`** (maps to cgroup v2 `memory.swap.max`): Caps maximum swap usage by the Node.js unit so a slow memory leak triggers a clean unit OOM restart instead of thrashing the entire 2 GiB swapfile and locking out `sshd`.
- **`OOMPolicy=kill`** + **`Restart=always`**: Terminates all processes in the unit cleanly upon a cgroup OOM event and restarts the unified service within `RestartSec=2s`.

#### Reference Unified `systemd` Unit (`/etc/systemd/system/qalart-api.service`)

```ini
[Unit]
Description=Qalart Unified Oracle Service (WebP Sharp API + FCM Dispatch + SSE + CSV Worker)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=qalart
Group=qalart
WorkingDirectory=/opt/qalart-api

# Allocator & threadpool bounds (install jemalloc from EPEL on Rocky Linux 9)
Environment="NODE_ENV=production"
Environment="UV_THREADPOOL_SIZE=2"
Environment="MALLOC_ARENA_MAX=2"
Environment="LD_PRELOAD=/usr/lib64/libjemalloc.so.2"

# Cap V8 old-space to 256 MiB (overrides Node 20's ~490 MiB default on 1 GB RAM)
ExecStart=/usr/bin/node --max-old-space-size=256 /opt/qalart-api/dist/server.js

# cgroups v2 memory & swap guardrails (systemd.resource-control(5))
MemoryAccounting=yes
MemoryHigh=420M
MemoryMax=520M
MemorySwapMax=256M
OOMPolicy=kill

LimitNOFILE=65535
Restart=always
RestartSec=2s

[Install]
WantedBy=multi-user.target
```

#### Reference `Nginx` SSE & Upload Location Block (`/etc/nginx/conf.d/qalart.conf`)

```nginx
# Top-level /etc/nginx/nginx.conf:
# worker_processes 1;
# worker_rlimit_nofile 8192;
# events { worker_connections 2048; }

server {
    listen 443 ssl http2;
    server_name api.example.com;

    ssl_buffer_size 4k; # Reduces per-connection TLS send buffer from 16k default
    client_max_body_size 12m; # Hard 12 MiB cap matching Sharp budget

    # Active-Ticket SSE stream
    location /v2/tickets/stream {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_cache off;
        proxy_buffer_size 4k;
        proxy_read_timeout 3600s;
        chunked_transfer_encoding off;
    }

    # Catalog WebP upload & FCM turn-dispatch API
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
    }
}
```

#### Linux Swapfile Guardrails on Rocky Linux 9.6 (1 GB RAM)

Enterprise Linux 9 guidelines recommend **2× physical RAM (`2 GiB`)** of swap on hosts with `< 2 GiB` RAM. On Rocky Linux 9.6's default **XFS** root filesystem (backed by OCI's 50 GB SSD Block Volume), allocate `/swapfile` using `dd` (avoid `fallocate` unwritten extents on XFS swapfiles) and set conservative `vm.swappiness=10`:

```bash
# 1. Create a contiguous 2 GiB swapfile safely on Rocky Linux 9 XFS
sudo dd if=/dev/zero of=/swapfile bs=1M count=2048 status=progress
sudo chmod 0600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# 2. Keep active Node.js/Nginx working set in RAM; swap only cold OS pages & spikes
sudo tee /etc/sysctl.d/99-qalart-memory.conf >/dev/null <<'EOF'
vm.swappiness = 10
vm.vfs_cache_pressure = 50
EOF
sudo sysctl --system
```

Why this works together without thrashing:
- Normal steady-state system footprint (`OS/Kernel ~210 MiB` + `Nginx ~15 MiB` + `Unified Node.js + 500 SSE ~100–165 MiB` = **`~325–390 MiB` total**) sits **well below** the `~972 MiB` physical RAM ceiling, so swap I/O during normal queue operation is **zero**.
- During a rare concurrent worst-case event (e.g., `dnf` background metadata refresh + a 12 MiB 25 MP progressive PNG upload), the 2 GiB swapfile absorbs cold OS pages while `MemoryHigh=420M` throttles/reclaims inside the Node cgroup and `MemorySwapMax=256M` + `MemoryMax=520M` prevent whole-VM lockup.

---

## Summary of Primary Sources Cited

1. **Firebase Pricing (Spark vs. Blaze Plan Comparison)**: https://firebase.google.com/pricing
2. **Cloud Firestore — Usage and Limits (Firebase)**: https://firebase.google.com/docs/firestore/quotas
3. **Cloud Firestore in Native Mode — Quotas and Limits (Google Cloud)**: https://docs.cloud.google.com/firestore/quotas
4. **Cloud Firestore — Understand Cloud Firestore Billing (Listener 30-min rule, index reads, minimum query charge, rules billing)**: https://firebase.google.com/docs/firestore/pricing
5. **Cloud Firestore — Understand Real-Time Queries at Scale**: https://firebase.google.com/docs/firestore/real-time_queries_at_scale
6. **Google Cloud Node.js Firestore SDK (`firebase-admin` underlying engine) — `Watch` & `ExponentialBackoff` Source**:
   - https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/watch.ts
   - https://github.com/googleapis/nodejs-firestore/blob/main/dev/src/backoff.ts
7. **Firebase Authentication — Limits (Instrumentless Spark DAU limits, account/email/Identity Toolkit limits)**: https://firebase.google.com/docs/auth/limits
8. **Firebase Admin SDK — Verify ID Tokens**: https://firebase.google.com/docs/auth/admin/verify-id-tokens
9. **Firebase Cloud Messaging — Throttling and Quotas (`600k/min`, `240/min` & `5,000/hr` per Android device, collapsible burst limit, `429` error taxonomy)**: https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas
10. **Firebase Cloud Messaging — Send Messages with Admin SDK (`sendEach` / `sendEachForMulticast` 500-target limit) & Payload Types (`4096` bytes)**:
    - https://firebase.google.com/docs/cloud-messaging/send/admin-sdk
    - https://firebase.google.com/docs/cloud-messaging/customize-messages/set-message-type
    - https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages
    - https://github.com/firebase/firebase-admin-node/blob/master/src/messaging/messaging-api-request-internal.ts
11. **`sharp` Official Documentation & Native Source (`cache`, `concurrency`, `limitInputPixels`, `fastShrinkOnLoad`, `webp`, Linux allocator)**:
    - https://sharp.pixelplumbing.com/performance/
    - https://sharp.pixelplumbing.com/install/#linux-memory-allocator
    - https://sharp.pixelplumbing.com/api-utility/
    - https://sharp.pixelplumbing.com/api-constructor/
    - https://sharp.pixelplumbing.com/api-resize/
    - https://sharp.pixelplumbing.com/api-output/
    - https://github.com/lovell/sharp/blob/main/src/sharp.cc
    - https://github.com/lovell/sharp/blob/main/src/utilities.cc
12. **`libvips` Official Evaluation Architecture & `webpsave.c` Frame Buffer Source**:
    - https://www.libvips.org/API/current/how-it-works.html
    - https://github.com/libvips/libvips/blob/master/libvips/foreign/webpsave.c
13. **GNU C Library (`glibc`) Manual — 39.3 Memory Allocation Tunables (`MALLOC_ARENA_MAX` / `glibc.malloc.arena_max`)**: https://sourceware.org/glibc/manual/latest/html_node/Memory-Allocation-Tunables.html
14. **Node.js 20 LTS Official CLI, Process Memory, Stream `highWaterMark` & V8 Heap Sizing Source**:
    - https://nodejs.org/docs/latest-v20.x/api/cli.html#--max-old-space-sizesize-in-megabytes
    - https://nodejs.org/docs/latest-v20.x/api/process.html#processmemoryusage
    - https://nodejs.org/docs/latest-v20.x/api/stream.html
    - https://github.com/nodejs/node/blob/v20.x/deps/v8/src/heap/heap.cc
    - https://github.com/nodejs/node/blob/v20.x/deps/v8/src/heap/heap.h
15. **NGINX Official HTTP Proxy & SSL Module Documentation (`proxy_buffering off`, `proxy_buffer_size`, `ssl_buffer_size`)**:
    - https://nginx.org/en/docs/http/ngx_http_proxy_module.html
    - https://nginx.org/en/docs/http/ngx_http_ssl_module.html
16. **`systemd.resource-control(5)` & Linux Kernel cgroups v2 Documentation (`MemoryHigh=`, `MemoryMax=`, `MemorySwapMax=`, `OOMPolicy=`)**:
    - https://www.freedesktop.org/software/systemd/man/latest/systemd.resource-control.html
    - https://www.kernel.org/doc/html/latest/admin-guide/cgroup-v2.html
17. **Oracle Cloud Infrastructure — Always Free Resources (`VM.Standard.E2.1.Micro`) & Rocky Linux 9.6 Release Notes**:
    - https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
    - https://docs.rockylinux.org/9/release_notes/9_6/
