# ShelfSmart

A simple, fast billing and stock app built for a single retail shop counter — inspired by **Bijadex**.

- **Live Demo:** https://shelfsmart-seven.vercel.app
- **GitHub Repository:** https://github.com/Ayush-AM/shelfsmart

---

## Quick Start (4 Commands)

**Prerequisites:** Node.js `>= 20` and `npm`.

1. **Copy the environment template** (`server/.env` is gitignored):
   ```bash
   cp server/.env.example server/.env
   ```
   *(On Windows PowerShell: `Copy-Item server\.env.example server\.env`)*  
   - Leave `MONGODB_URI` blank to run instantly using the built-in local in-memory MongoDB ReplicaSet (great for testing; resets on restart), **or** paste your local/Atlas `MONGODB_URI` for permanent storage.
   - Optionally add `GEMINI_API_KEY` for AI-powered stock restock predictions.
2. **Install dependencies and start both frontend (`:5174`) and backend (`:4001`):**
   ```bash
   npm install
   npm run dev
   ```
3. **Run all 9 automated tests** (uses an in-memory MongoDB ReplicaSet — no external DB needed):
   ```bash
   npm test
   ```

---

## What It Does (In Plain Terms)

1. **Counter Billing (`Counter` tab)**
   - Tap items on the shelf to build a bill, adjust quantities, and pick a payment mode (**Cash**, **UPI**, or **Udhaar / Credit**).
   - **All-or-Nothing Stock Rule:** Saving a bill reduces shelf stock inside a MongoDB transaction. If *any* item does not have enough stock, the **whole bill is rejected (`409`) and nothing changes** — not even for the other items on the same bill.
   - **Optional GST:** Off by default. If the counter operator checks **Add GST (optional)**, they can pick `5%`, `12%`, `18%`, `28%`, or a custom `%`, and the bill calculates exact **CGST + SGST** automatically.
   - **Receipt Preview & PDF Download:** Click **Print** on any saved bill to preview the receipt, **Copy** a text receipt for WhatsApp, **Download PDF** (`receipt-<billNumber>.pdf`), or **Print**.

2. **Stock & Retailer Margin (`Stock` tab)**
   - Add new items or inline-edit existing ones with **Buy Price** (wholesale cost), **Sell Price** (counter price), and **Stock Qty**.
   - Shows live per-item profit margin (`₹` and `%`) so the shopkeeper knows their real margin separately from GST.

3. **Today's Ledger & Pending Khata (`Today` tab)**
   - Shows **Today's Sales**, **Today's Profit (strictly excluding GST)**, **Bills Saved**, **Units Sold**, and a **Cash vs. UPI vs. Pending Udhaar** breakdown.
   - Lists unpaid **Pending Khata (Udhaar)** bills with one-click **Mark Paid (Cash)** / **Mark Paid (UPI)** buttons.
   - Shows the **5 lowest-stock items** with a `+10` quick restock button.

4. **Shop Insights & AI Stock Report (`Insights` tab)**
   - Displays **Shelf Inventory Value**, **7-Day Sales & Net Profit**, **Average Bill**, **7-Day Sales Trend**, **Top Selling Items**, and **Export Stock CSV**.
   - Includes a **Smart Stock Forecast** powered by Gemini (`@google/genai`) on the backend with an automatic velocity-based fallback if the AI service is busy or unconfigured.

---

## Project Structure

```text
shelfsmart-cloud/
├── api/
│   └── index.mjs           # Unified Vercel serverless entry (connects & wraps Express)
├── server/                 # Node.js + Express + TypeScript + Mongoose
│   ├── .env.example        # MONGODB_URI, PORT, CORS_ORIGIN, GEMINI_API_KEY template
│   └── src/
│       ├── db.ts           # MongoDB connection & health check helpers
│       ├── errors.ts       # Typed AppError & InsufficientStockError (409)
│       ├── models/         # Item & Bill Mongoose schemas + indexes
│       ├── services/
│       │   ├── inventory.ts# Item CRUD, margin math & lowest-stock queries
│       │   ├── billing.ts  # Atomic transaction + standalone fallback, GST & Khata
│       │   ├── analytics.ts# 7-day sales, profit & inventory valuation
│       │   └── forecast.ts # Gemini stock predictions + deterministic fallback
│       ├── app.ts          # Express routes (/api/bootstrap, items, bills, summary, etc.)
│       ├── app.test.ts     # 9 Vitest + Supertest + MongoMemoryReplSet integration tests
│       └── seed.ts         # Deterministic starter shop inventory (10 items)
├── client/                 # React 19 + Vite + TypeScript
│   └── src/
│       ├── styles/         # Slate Atelier OKLCH tokens, responsive CSS & print styles
│       ├── api.ts          # Typed API client with 15s timeout
│       └── components/     # CounterView, InventoryView, TodayLedgerView, InsightsView, ReceiptModal
├── vercel.json             # Unified Vercel build, Mumbai region (bom1) & API rewrites
├── render.yaml             # Optional standalone Render deployment blueprint
└── docs/
    ├── ARCHITECTURE.md     # Database schema, transaction flow & UI architecture
    ├── API.md              # Full REST API contract & error responses
    └── DEPLOYMENT.md       # Cloud deployment guide (Vercel + MongoDB Atlas / Render)
```

---

## Documentation

- [AI_LOG.md](./AI_LOG.md) — Honest log of AI tools used, key prompts, bugs caught & fixed, and manual checks
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Data model, atomic transaction flow, and frontend design
- [docs/API.md](./docs/API.md) — REST endpoints, request/response examples, and error codes
- [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) — Step-by-step cloud deployment guide
