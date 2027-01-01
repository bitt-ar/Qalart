# Cloudflare Worker + D1 (SQLite) Primary Database with Stateless 1 GB RAM Oracle Edge

> **Supersedes** the Cloud Firestore storage layer in [ADR 0002](0002-clean-slate-firestore-and-unified-oracle-api.md) and [ADR 0003](0003-portable-persistence-seam-and-firestore-v2-security.md) while retaining the **Persistence Seam** (`D1Adapter` implementing the same repository interfaces) and the dual-channel Android notification contract in [ADR 0001](0001-dual-channel-android-turn-alerts.md).

Qalart v2.0 uses **Cloudflare Workers + Cloudflare D1 (SQLite)** (Free tier: 5M row reads/day, 100k row writes/day, 100k Worker requests/day, 10ms CPU, 500 MB/DB, 5 GB total, 7-day Time Travel) as its **sole persistent database and authorization control plane**, **Firebase Spark** exclusively for **Google Sign-In (Firebase Auth)** and **FCM HTTP v1** push notifications (zero Firestore), and the **1 GB RAM Oracle Cloud VM (`qalart-api`)** strictly as a **100% stateless CPU/IO engine** for WebP image processing (`/v1/images/*`) and live **SSE** fan-out (`/v2/stream/*`).

## Considered Options

- **Cloud Firestore (Spark) as primary database (previous ADR 0002/0003):** Superseded because Spark's hard project-wide 50,000 reads / 20,000 writes daily cap ceilings the free platform at ~20–30 busy shops/day (~3,000–4,500 Guests/day) with zero managed backups or TTL.
- **Hybrid Firestore (live hot data) + Cloudflare D1 (failover or cold archive):** Rejected because live failover introduces split-brain divergence when Spark exhausts mid-day, while maintaining dual NoSQL + SQL schemas doubles engineering complexity without lifting Spark's 20k daily write cap on live queues.
- **Local SQLite (WAL) inside Oracle VM `qalart-api`:** Deferred because keeping the database managed on Cloudflare D1 consumes 0 MB RAM on the 1 GB Oracle VM, provides 7-day Time Travel plus nightly `wrangler d1 export` backups, and scales seamlessly to 200+ active shops/day at $0/month (or $5/month flat for 25B reads / 50M writes).
- **Cloudflare Tunnel (`cloudflared`) vs. Authenticated Origin Pulls (mTLS) + CF IP `ipset`:** Rejected `cloudflared` (~25–60 MB RSS Go daemon) on the 1 GB RAM VM in favor of Nginx AOP mTLS + `firewalld` CF-range `ipset` + `default_server { return 444; }` + `HMAC-SHA256` (±60s + nonce) on `/internal/dispatch` (**0 MB extra RAM**).

## Consequences

- **One configurable orange-clouded hostname (`PUBLIC_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL`):** Worker Route strictly matches `/api/*` (never `/*`). `/v1/images/*` (immutable edge-cached = free Cloudflare CDN) and `/v2/stream/*` (proxied SSE with 25s heartbeat beating the 100s idle timeout, Nginx `proxy_buffering off`, `gzip off`) route through Cloudflare to Oracle. No DNS-only `live.` subdomain is ever created (protecting the VM origin IP and `/v1/images` `sharp` pipeline behind Cloudflare WAF).
- **Oracle VM holds zero authoritative state, zero D1 access, zero Google credentials, and zero FCM tokens:** All FCM HTTP v1 sending moves into the Cloudflare Worker (caching the imported `CryptoKey` + 55-min OAuth2 bearer token per isolate, ~3ms worst-case cold CPU, sending `notification + data` with `body_loc_key`/`body_loc_args` for all 6 languages and deterministic `android.notification.tag = "qalart_<ticketId>_<eventSeq>"`), saving ~20–30 MiB RSS (`firebase-admin` removed from Oracle) and guaranteeing **0% deploy loss on `turn_called` FCM alerts** during Oracle VM restarts.
- **Unified `HMAC-SHA256` dual-key primitive (`HMAC_SECRET` / `HMAC_SECRET_PREV`):** Powers `ticketToken` (24h sliding TTL), `streamToken` (15-min TTL minted post-Firebase-RS256 & D1 `team_members` check), rotatable `queueInviteToken`, and `/internal/dispatch` (±60s + nonce).
- **Self-healing SSE without outbox or `/api` polling:** Every `EventSource` (re)open triggers exactly one unconditional `GET /api/.../state` (except initial join), and in-stream `queues.version` jumps trigger a refetch. Client `/api` polling is strictly forbidden as an architectural invariant. SSE caps: `1` connection per `ticketToken` (new evicts old), global `500` split `420` Guest / `80` Operator-Team (env-configurable), and `50` per `CF-Connecting-IP` flood backstop (safe for store Wi-Fi/CGNAT).
- **CSV & `.xlsx` stay off Oracle:** Client parses CSV (≤100 rows) → `Worker /api/catalog/import` atomic `batch()`; `.xlsx` runs 100% on-device (≤12-month window).
- **Durable backups beyond Time Travel:** Nightly `wrangler d1 export` via systemd timer on Oracle's 50 GB SSD (gzip, 30-day retention) + weekly off-box copy.
- **Explicitly accepted risk (Cloudflare SPOF):** Routing `/api/*`, `/v1/images/*`, `/v2/stream/*`, and FCM dispatch through Cloudflare makes Cloudflare a single point of failure for live availability during a global CF outage; persistent state remains durable in D1 and clients self-heal automatically upon recovery. This is an explicitly accepted trade-off for $0/month operation at 10× Spark capacity.

## Amendment 2027-01-01 (guest web page)

The guest web page (`/j/<CODE>`, spec #56) amends the self-healing SSE consequence above in three respects; the rest of this ADR is unchanged:

- **Fallback polling on the web page only:** the guest web page may ask for the state of its own Ticket every 20 s, growing to 120 s on repeated errors, ONLY while its stream (`/v2/stream/tickets/<id>`) is refused or lost. In the apps, client `/api` polling stays forbidden as before.
- **Per-address stream cap raised to 200:** the flood backstop per `CF-Connecting-IP` is `200` connections instead of `50`, because all guests of a shop share the address of its Wi-Fi (and CGNAT). The totals do not change: `420` Guest and `80` Operator-Team connections within the global `500`.
- **Guest web origin on the guest stream only:** the browser origin of the guest web page may open the guest Ticket stream (`/v2/stream/tickets/<id>`) and no other stream; operator and user streams keep their existing origins.
