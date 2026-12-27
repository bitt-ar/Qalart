# Clean-Slate Firestore v2 Schema with Unified 1 GB RAM Oracle Node.js Service

> **Status: Superseded by [ADR 0004](0004-cloudflare-d1-worker-primary-db-and-stateless-oracle-edge.md).** The unified single-process 1 GB RAM Oracle VM (`qalart-api`) and `HMAC-SHA256` Guest token principles carry forward, while persistent storage and FCM dispatch moved from Firestore Spark to **Cloudflare Workers + D1 (SQLite)**.

Qalart v2.0 keeps **Cloud Firestore (Firebase Spark free plan)** as its sole persistent database using a **clean-slate v2 schema built from scratch** (explicitly discarding the legacy v1 Firestore layout rather than maintaining backward-compatible v1 data migration), while consolidating all Oracle Cloud VM (`1 GB RAM`, Rocky Linux 9.6) workloads into **one unified Node.js 20 `systemd` service (`qalart-api`)** with **zero backend Firestore `onSnapshot` listeners**. **Operators** authenticate to `qalart-api` with Firebase ID Tokens, while accountless **Guests** receive a 24-hour scoped `HMAC-SHA256` `ticketToken` for active-**Ticket** SSE streams and **En Route** / **Change Request** event dispatches.

## Considered Options

- **Keep two separate Oracle Node.js services (`foodq-image-api` + `foodq-notifier`) with backend `collectionGroup('entries')` listener:** Rejected because duplicate V8/`firebase-admin` isolates waste ~60–120 MiB on a 1 GB RAM VM, and `firebase-admin`'s RAM-only `resumeToken` re-reads the entire matching dataset on restart and permanently dies after 10 retries if Spark hits `RESOURCE_EXHAUSTED`.
- **Migrate persistent database onto PostgreSQL/MongoDB on the Oracle VM:** Rejected because running a database server alongside Rocky Linux, Nginx, Node.js, and `sharp` inside 1 GB RAM risks OOM and introduces manual backup/recovery overhead, whereas Spark Firestore stays well within 50k reads / 20k writes per day when documents are aggregated properly.
- **Preserve and migrate the v1 Firestore database structure:** Rejected because the v1 schema is cluttered and unoptimized for Spark read quotas (1 doc per product, raw scans for reports); v2.0 starts with a clean Firestore layout and retires `foodq-notifier`.

## Consequences

- **Firestore v2 schema MUST enforce Spark quota budgets by design:** Pack each store's **Catalog** (~100 items max) into 1–2 compact documents (1 read per customer menu browse), maintain pre-aggregated daily/monthly **Ledger** rollups (1–12 reads per report period), and fan out live waiting-queue updates to **Guests** over Oracle SSE + FCM instead of redundant client-wide `onSnapshot` queries.
- **Strict 1 GB RAM guardrails on `qalart-api`:** Run with `--max-old-space-size=256`, `UV_THREADPOOL_SIZE=2`, `sharp.cache(false)`, `sharp.concurrency(1)`, a 1-permit in-process image upload semaphore, `LD_PRELOAD=/usr/lib64/libjemalloc.so.2` (or `MALLOC_ARENA_MAX=2`), Express `compression()` bypassed on SSE routes, `stream.pipeline()` for throttled CSV imports (< 5 MiB RAM, 1 active job per **Operator**), Nginx `proxy_buffering off`, `systemd` `MemoryHigh=420M` / `MemoryMax=520M` / `MemorySwapMax=256M`, and a 2 GiB swapfile.
- **No legacy v1 Firestore coexistence:** Existing v1 `1.0.29` clients will not share the v2 database; `foodq-notifier` is retired once v2.0 (`versionCode: 40`) ships, while `/v1/images` paths remain clean and stable.
