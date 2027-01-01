# Qalart

Smart queue management, optional self-ordering **Catalog**, lightweight counter POS, and store operational/financial tracking for any queue-based business.

## Language

### Actors & Teams

**Operator**:
A signed-in business owner or **Team** member who runs **Main Queues**, serves **Tickets**, and manages the store's **Catalog** and **Ledger**.
_Avoid_: Admin, cashier, merchant

**Guest**:
A customer with a place in a **Main Queue** or **Sub-Queue**, without an account, who follows their **Ticket** on their own device or holds a **Walk-In Ticket**.
_Avoid_: Anonymous user, client, visitor

**Team**:
A shared workspace owned by an **Operator** where invited staff members collaboratively serve one active **Main Queue** under their own **Caller Identity**.
_Avoid_: Organization, group, shift

**Caller Identity**:
The display name of the **Operator** or service station (such as *"Counter 2"* or *"Sara"*) announced to a **Guest** and shown on the **TV Board** when calling a **Ticket**.
_Avoid_: Counter queue, staff tag

### Queues & Tickets

**Main Queue**:
A live waiting line run by a solo **Operator** or a **Team** that orders all active **Tickets** chronologically first-come, first-served.
_Avoid_: Line, room, counter list

**Sub-Queue**:
A named branch inside a **Main Queue** (such as a table, room, doctor, or service window) with its own join code/QR, optional capacity limit, and availability state (`Open`, `Full`, `Occupied`, or `Hidden`) — selectable directly or via the **Sub-Queue Picker** — whose **Tickets** share the **Main Queue**'s chronological serving order.
_Avoid_: Child queue, table queue, zone

**Sub-Queue Picker**:
An optional store setting that prompts a **Guest** who scans or enters a **Main Queue** code to choose from its available **Sub-Queues** in a pop-up before joining, and also enables in-**Ticket** **Sub-Queue Switch** while waiting.
_Avoid_: Sub-queue redirect, branch modal

**Sub-Queue Switch**:
Moving an active waiting **Ticket** from one **Sub-Queue** to another within the same **Main Queue** (by scanning another **Sub-Queue** QR or via the **Sub-Queue Picker**), which places the **Ticket** at the back of the **Main Queue** to preserve fairness.
_Avoid_: Queue transfer, branch jump

**Manual Release**:
An optional **Sub-Queue** occupancy mode in which completing a **Ticket** leaves the **Sub-Queue** marked `Occupied` (preventing new joins) until an **Operator** explicitly marks it available again.
_Avoid_: Table lock, hold mode

**Ticket**:
A **Guest**'s numbered place in a **Main Queue** (optionally tagged with a **Sub-Queue** and carrying an **Order**), moving through waiting, called, **En Route**, no-show moved-to-back, completed, or cancelled states.
_Avoid_: Entry, pass, voucher

**Walk-In Ticket**:
A **Ticket** that an **Operator** opens for a **Guest** without a phone, called only by the **TV Board** or aloud because no device follows it, and handed over as a printed slip or a spoken number.
_Avoid_: Manual ticket, external guest, offline ticket

**En Route**:
An acknowledgment state on a called **Ticket** triggered when the **Guest** taps *"I'm on my way"* (from the turn notification or in-app alert), signaling the **Operator** that the **Guest** is approaching and should not be marked as a no-show.
_Avoid_: Ack, coming flag

**Standard Queue Mode**:
The store entry mode when **Catalog** self-ordering is off, registering a **Guest**'s **Ticket** immediately upon scanning a QR or entering a code (or after picking via the **Sub-Queue Picker**).
_Avoid_: Simple mode, ticket-only mode

**Product Menu Mode**:
The store entry mode when **Catalog** self-ordering is on, opening the **Catalog** first and registering a **Ticket** only after the **Guest** confirms.
_Avoid_: Store mode, POS entry

**TV Board**:
A live, read-only big-screen status display on the local network showing the active **Main Queue**'s serving number, waiting **Tickets**, **Sub-Queue** tags, join QR, and live call-out banner.
_Avoid_: Kiosk, external monitor

### Orders, Catalog & Finance

**Catalog**:
The store's categorized collection of products or services (untracked/unlimited or stock-tracked, with optional unit cost and **Item Variants**) available to attach to an **Order**.
_Avoid_: Pantry, menu database

**Item Variant**:
An optional size, tier, or configuration of a **Catalog** item (such as *Small / Medium / Large* or *Standard / VIP*) that carries its own price.
_Avoid_: Modifier tree, SKU sub-item

**Order**:
The confirmed itemized selection of **Catalog** items and quantities attached to a **Ticket**.
_Avoid_: Cart, basket

**Change Request**:
A post-confirmation modification to an **Order** submitted by a **Guest** that stays pending until an **Operator** explicitly approves or declines it.
_Avoid_: Silent edit, order patch

**Operational Burden**:
A business overhead or recurring/fixed cost recorded directly by category (8 standard localized categories plus up to 10 custom categories) and amount, optionally flagged as a fixed monthly burden for daily pro-rata visibility.
_Avoid_: Purchase, generic expense

**Stock Purchase**:
An inventory procurement cost recorded with quantity and unit price that can optionally replenish a tracked **Catalog** item's stock and suggest updating its unit cost price.
_Avoid_: Burden, overhead

**Burden Preset**:
A saved one-tap template (optionally scheduled as a monthly reminder requiring **Operator** confirmation) for rapidly logging frequent **Operational Burdens** or **Stock Purchases**.
_Avoid_: Auto-charge, blind recurring entry

**Net Cash Profit**:
Actual cash-basis store profit calculated as total completed **Order** sales minus **Operational Burdens** and **Stock Purchases** for the selected period.
_Avoid_: Double-deducted profit, estimated net

**Product Gross Margin**:
An analytical per-item profitability metric (`Selling Price − Unit Cost Price`) derived from **Catalog** items with optional cost prices, displayed separately and never deducted a second time from **Net Cash Profit**.
_Avoid_: Cash profit, net margin

**Ledger**:
The unified store record of completed **Ticket** sales, **Operational Burdens**, **Stock Purchases**, and queue operational performance summaries (wait times, service times, peak hours, **Sub-Queue** load, and **Caller Identity** activity) driving financial and operational reports.
_Avoid_: Wallet feed, transaction dump
