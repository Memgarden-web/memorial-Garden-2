# Sweet Solace — One Family, One Checkout
### A plain-language guide to the updated four-site system

---

## The big picture

Your four sites now work as **one connected memorial experience**:

```
        ┌─────────────────────────────────────────────┐
        │            THE MEMORIAL SHOP                │
        │   (the money centre — one HandyPay account)  │
        │  • Central checkout for ALL purchases        │
        │  • Accounting (Income / Expenses / Taxes)    │
        │  • Refunds & Shop Credits                     │
        │  • Stock in 4 compartments (see below)        │
        └──────────────┬──────────────────────────────┘
                        │  every payment in the family
        ┌───────────────┼───────────────────────────┐
        ▼               ▼                           ▼
  MEMORIAL WALL    MEMORIAL PLOT            HALLS & GARDENS
  (the main site:  (the 3D Garden Plot    (the 360° Hall, Extension
  accounts, plans,  + 3D Viewing Hall)    Garden & Pets Paradise)
  memorials)
```

**The person who creates a memorial (the "creator") gets one passcode —
`MEM-XXXX` — shown in their Dashboard on the Memorial Wall. That single
passcode now unlocks their creator controls everywhere: the Garden Plot,
the Viewing Hall, the Hall/Garden studio and Pets Paradise. They never type
it twice.**

**Guests they invite just click links — nothing to type at all.**

---

## What changed on each site (nothing visual changed)

### 1. Memorial Wall (sweetsolace-memorial-garden-1)
- **Plan upgrades now go through the Shop.** Clicking UPGRADE sends the
  buyer to the Shop's checkout page; after paying they return automatically
  and the plan activates instantly (with the payment webhook as backup).
- **Refund requests are mirrored to the Shop**, so you approve them from
  one place (either site works).
- **Every Garden link now carries the creator's passcode and the
  memorial's category**, so creators land in Host mode and the Shop opens
  the right stock compartment automatically.

### 2. Memorial Plot (sweetsolace-memorial-garden-2)
- The creator's **MEM-XXXX passcode is remembered on their device** —
  returning to their Plot or Hall auto-unlocks Host controls.
- Links to the Extension Garden, Memorial Hall and Pets Paradise **carry
  the passcode along**, so the creator stays unlocked everywhere.
- The Shop link in the "Expand" modal opens the right compartment.

### 3. Halls & Gardens (sweetsolace-memorial-garden-halls)
- **Memorial-aware:** a Hall opened from a memorial is permanently tied to
  that memorial — every visitor of the same memorial lands in the same
  Hall (it used to be a random room each time).
- **Passcode auto-unlock:** arriving with the memorial's passcode unlocks
  a "Memorial Host" session (owner-style shopping controls).
- **All emblem purchases go through the central Shop checkout** — the
  Hall keeps handling the basket/auto-place/ledger exactly as before.
- **Pets Paradise:** passcode auto-unlock + remembered on device; purchases
  go through the Shop; keepsake unlock/basket fulfilment unchanged.

### 4. Shop (sweetsolace-shop) — the big one
- **Central checkout page** (`checkout.html`): every purchase in the
  network is paid here with your single HandyPay arrangement — Wall plans,
  Hall emblems, Pets keepsakes and Shop items.
- **Four stock compartments** (the filter pills):
  - 🌹 Adult Human Memorial Halls & Gardens
  - 🧸 Kids Human Memorial Halls & Gardens
  - 🐾 Pets Memorial Halls & Gardens
  - 🎁 Miscellaneous
  Links from the other sites auto-select the right one (a child memorial
  opens Kids stock; a pet memorial opens Pets stock).
- **Full Accounting system** (Site-Admin → 📊 Accounting):
  - Income, Expenditure and estimated Taxes
  - Daily, monthly and annual views + today/this month/this year cards
  - Set your own tax rate (default 15%)
  - Record real expenditures (hosting, licences…)
  - Export the whole ledger to CSV for your accountant
- **Refunds** (Site-Admin → ↩ Refunds):
  - Requests from the Wall arrive here automatically
  - Approve = money back via HandyPay · → Credit = kept as Shop Credit
  - Refund any recent transaction directly
  - The Wall automatically downgrades refunded plans
- **Shop Credits** (Site-Admin → 🪙 Credits):
  - Every customer has a balance + private claim code (SC-XXXX)
  - Grant/adjust credit manually; customers spend it at checkout
  - Refunds can be converted to credit instead of cash

---

## Deploying the update (about 15 minutes)

Deploy each folder to its own Netlify site, same as you always do
(drag-and-drop or GitHub — no build command, publish directory `.`):

| Folder in this download | Netlify site |
|---|---|
| `memorial-wall` | sweetsolace-memorial-garden-1 |
| `plot` | sweetsolace-memorial-garden-2 |
| `halls-gardens` | sweetsolace-memorial-garden-halls |
| `shop` | sweetsolace-shop |

**Deploy the Shop LAST** — the other sites now link to its checkout page.

### Environment variables to check once (Netlify → each site → Environment variables)

On the **Shop**:
- `HANDYPAY_API_KEY` — your existing single HandyPay key ✱required
- `HANDYPAY_WEBHOOK_SECRET` — ✱must match the Wall's value (see below)
- `SHOP_ADMIN_PASSCODE` — the Site-Admin passcode (default `solace2026` — change it)

On the **Memorial Wall** (mostly what you already have):
- `HANDYPAY_WEBHOOK_SECRET` — same value as the Shop's
- everything else unchanged

On the **Plot** and **Halls & Gardens** sites: unchanged (they already have
their Supabase keys and `GARDEN_PASSCODE_SECRET`).

### One-time HandyPay webhook pointing (5 minutes)

Because the Shop now creates every payment session, HandyPay only needs to
notify the Shop, which forwards to the Wall automatically:

1. On the Shop's Netlify site, add `HANDYPAY_ADMIN_TOKEN` = any random
   text, redeploy.
2. Open this URL once (replace YOUR_TOKEN):
   `https://sweetsolace-shop.netlify.app/.netlify/functions/handypay?action=register-webhook&token=YOUR_TOKEN`
3. It prints a secret — paste it into `HANDYPAY_WEBHOOK_SECRET` on the
   **Shop** and on the **Memorial Wall**, redeploy both.

If you skip this step, everything still works — payments are confirmed
when the buyer returns to the site; the webhook is just a safety net.

---

## A quick tour of the money flow

1. A creator (or a guest) clicks a buy button anywhere in the family.
2. They land on the Shop's **checkout page**: item, quantity, email, and an
   option to apply Shop Credit.
3. They pay with HandyPay (card, Caribbean bank settlement via Stripe).
4. The Shop verifies the payment, records it in the **central ledger**
   (with the estimated tax), and sends them straight back to where they
   came from.
5. The site they returned to fulfils the order — Hall basket/auto-place,
   Pets keepsake unlock, Wall plan activation + Garden plot assignment.

Refunds are the same in reverse: request (or direct refund) → Shop
processes it via HandyPay or converts it to credit → the Wall is told to
downgrade the plan if it was a plan purchase → the books are updated.

---

## Suggestions for later (no action needed now)

Since you asked for ideas to make the product more practical:

1. **Payout schedule** — HandyPay settles to your bank on its own cadence;
   the "Expenditure" tab lets you record bank fees when they appear.
2. **Receipts** — every transaction keeps its HandyPay session id, so you
   can always match a customer question to a specific payment.
3. **The tax estimate** is deliberately labelled "estimated" — your
   accountant should confirm the rate for your jurisdiction; change it any
   time in Site-Admin → Accounting.
4. When you're ready for **plot upgrades** (Premium/Estate plots the Wall
   already advertises as "coming soon"), they can be added as Shop items
   in the relevant compartment — the plumbing is already in place.

---

## Update 2 — what's new in this release

### 1. The "Back to Memorial" button is now unmissable
When the Shop opens in its own window from another Sweet Solace space, the
return button at the top is now a solid gold button with a gentle pulsing
glow — nobody gets lost on the way back.

### 2. Pets Paradise purchases got the full treatment
- **Quantity selection** — a − / + stepper on every item card (works for
  Shop items and Hall emblems too).
- **Delivery choice at purchase time** — creators pick one of three:
  **Place Immediately** (unlocked for placement right away), **Send to
  Basket** (for later), or **Convert to Store Credit**.
- **The Owner Basket** now has three clear actions per item:
  **🪄 Place**, **🪙 To Credit** and **✕ Remove**, with quantities shown.
- The in-page Shop is the purchase path again (the "Open Shop" button on
  Pets Paradise), with the full central Shop one click away via
  "🛍️ Browse the full Memorial Shop".

### 3. Passcode reliability on Pets Paradise / the Hall
The MEM-XXXX passcode now verifies against this site's service with an
**automatic fallback to the Memorial Plot site's service**, plus clear
messages when something is wrong (wrong code vs. service misconfigured).
After the Plot package from this release is deployed, the passcode works
everywhere even if one site's service is down.

### 4. Buyers return to where they started
A bug was fixed where a buyer returning from HandyPay could land on the
Shop's home page instead of the page they came from. The checkout now
carries the full context through the payment round-trip.

### 5. Shop Credit got easier to use
- **"Convert this purchase to Shop Credit"** checkbox at checkout (any
  purchase except Wall plans) — the claim code is displayed right after
  payment.
- After using credit once, the email + claim code are remembered on that
  device and auto-filled next time.
- Admins get **📋 Copy code** and a ready-to-send customer message in the
  Credits tab, and refund-to-credit conversions show the claim code.

**Where to find a claim code:** Site-Admin → 🪙 Credits → enter the
customer's email. Customers receive it from you when you grant credit or
convert a refund, or see it on-screen when they convert a purchase.

---

## Update 3 — passcode entry polish + Shop basket note

- The Pets Paradise passcode field no longer triggers the browser's saved-
  password dropdown when you click into it (it is now marked as a one-time
  passcode entry). Any small popup that still appears is your own browser's
  password manager — it can be ignored.
- The Shop's own Owner Basket (seen when browsing the Shop directly) now
  explains why it has no Place button: items bought while browsing the Shop
  directly are your purchase record; to place items into a space, open the
  Shop from inside that space and the purchase returns there automatically.

**Reminder — why passcode/purchases misbehave until the packages are
deployed:** the versions currently deployed on the Halls & Gardens site
predate the passcode fixes (the old page sent the passcode in a way the
service never read, so every code showed "Invalid") and the old purchase
flow opened the Shop in a separate tab and never delivered the item back.
Deploying the four latest zips replaces both paths.

---

## Update 4 — Pets Paradise stock sync, no more flicker, calmer navigation

### 1. The Pets Paradise storefront now shows the Shop's stocked items
This was the big one. Items stocked in the Shop under 🐾 **Pets Halls &
Gardens** (and 🎁 Miscellaneous) now appear automatically in the Pets
Paradise storefront — no re-stocking needed. The Shop's admin catalog is
synced to the central store the moment you save it, and Pets Paradise
pulls it in whenever the page or the storefront opens.

### 2. Anything bought anywhere can be placed in the cabinet
When a purchase made anywhere in the network (including the full Memorial
Shop) returns to Pets Paradise, the item is registered automatically and
unlocked for placement — even items bought before this update. Creators
see "added to your Pets Paradise stock" and the item appears in the
placement choices for every cabinet slot. (The cabinet has a fixed number
of shelf *positions* by design — any unlocked item can go into any
position, replacing what's there.)

### 3. The post-upgrade flicker on the Wall — fixed
This was a genuine bug: after an upgrade, the page re-confirmed the
payment on every redraw in an endless loop, replaying the celebration
animation constantly. It now confirms exactly once, cleans the URL, and
settles. Verified: exactly one confirmation call per upgrade.

### 4. More time on the thank-you page
The payment receipt page now holds for **10 seconds** (12 for
credit conversions) and shows a **⏸ Stay on this page** button that
pauses the auto-return completely — read it at your own pace.

### 5. No more tab pile-up
Moving between spaces (Wall → Garden → Hall → Pets → Shop) now stays in
the same browser tab; every page has clear Back buttons and the checkout
returns you automatically. Only genuine downloads (PDF titles, printing)
still open separately.

### 6. Why the Shop lost its keys on redeploy
Environment variables belong to the *site*, not the files. Deploying a zip
as a brand-new site (or a fresh drag-and-drop that creates a new deploy
target) starts with empty variables. To keep keys: deploy onto the
**existing** site (open the site in Netlify → Deploys → drag the zip
folder there), or connect the site to GitHub so pushes update it in place.
