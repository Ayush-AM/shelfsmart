# AI_LOG.md

An honest, plain-English log of how AI tools were used to plan, build, debug, and verify **ShelfSmart** — including real mistakes the AI made and how I caught and fixed them.

---

## 1. Tools Used & What For

| Tool | What it was used for |
| --- | --- |
| **Antigravity (AI Coding Agent)** | Architecture planning, Express + Mongoose backend, `MongoMemoryReplSet` automated test suite, React + TypeScript UI (`Slate Atelier` theme), Optional GST, Retailer Profit Margin, Cash/UPI/Udhaar Khata, Insights & Gemini forecast integration, PDF receipt export, Vercel deployment setup, and documentation. |
| **Google GenAI SDK (`@google/genai`)** | Server-side AI stock restock predictions (`gemini-3.5-flash-lite` / `gemini-3.6-flash` with deterministic velocity fallback). |
| **TypeScript (`tsc`), Vitest & Live Browser Testing** | Static type-checking, 9 automated backend integration tests, and end-to-end verification on both localhost and the live Vercel deployment. |

---

## 2. Key Prompts & Instructions I Gave

1. **Core Architecture & Stock Rule**
   > Build ShelfSmart with React (TypeScript) on the frontend and Node.js + Express + Mongoose connected to MongoDB. Items must support add/edit/list, Today's summary must show today's sales and the 5 lowest-stock items, and saving a bill must reject the whole bill with zero changes if any item lacks stock.
2. **Clean Shopkeeper-Friendly UI**
   > Remove all technical/database jargon (`MongoDB Connected`, `ACID`, `API`, `Cloud`) from the live dashboard so it feels like a real retail shop app.
3. **Insights, AI Stock Forecast & Extras**
   > Add an Insights/Analytics page with AI stock predictions using a Gemini API key, CSV stock export, and printable/downloadable PDF receipts.
4. **Real Retail Counter Needs: Optional GST, Retailer Margin & Khata**
   > Add an optional GST slot (5%/12%/18%/28% or custom %), track wholesale buy price vs. sell price to calculate net profit excluding GST, and support Cash / UPI / Udhaar credit bills with Pending Khata settlement.
5. **Production Polish & Bug Fixes**
   > Deploy live to Vercel + MongoDB Atlas, fix slow initial loading on cold starts, and replace the WebView print-preview error with an in-app Receipt Preview Modal and real PDF download.

---

## 3. Where the AI Was Wrong or Unsafe — and How I Caught & Fixed It

### Catch 1: Deprecated / Unavailable Gemini Model Names (`404` & `503`)
- **What went wrong:** The AI first configured `gemini-3-flash-preview` and `gemini-2.5-flash` for the stock forecast endpoint. Both failed at runtime with HTTP `404 NOT_FOUND` for this API key/version.
- **How I caught it:** Checked the running server logs when opening the Insights tab and ran `ai.models.list()` to inspect which models the key actually supports.
- **How it was fixed:** Switched `server/src/services/forecast.ts` and `server/.env` to `gemini-3.5-flash-lite` with fallback candidates (`gemini-3.6-flash`, `gemini-3.5-flash`) plus a deterministic sales-velocity fallback whenever external models hit `503 UNAVAILABLE` traffic spikes.

### Catch 2: Stale Item IDs & Proxy Disconnect Causing `"Could not save bill"`
- **What went wrong:** In local dev without `MONGODB_URI`, the seed script generated new random `ObjectId`s on every server restart. Clicking **Save Bill** in an already-open tab sent stale item IDs (or hit the Vite proxy mid-restart), causing a generic `"Could not save bill. Please try again."` error.
- **How I caught it:** Spotted the red error banner in a live screenshot when saving a `₹313.00` bill.
- **How it was fixed:** Assigned deterministic `ObjectId`s (`660000000000000000000001`–`010`) in `server/src/seed.ts`, handled non-JSON startup errors clearly in `client/src/api.ts`, and added automatic shelf refresh in `CounterView.tsx` on `ITEM_NOT_FOUND` or `INSUFFICIENT_STOCK`.

### Catch 3: Standalone Local MongoDB Rejecting Multi-Document Transactions (`code: 20`)
- **What went wrong:** MongoDB Atlas (and `MongoMemoryReplSet` in tests) supports `session.withTransaction(...)`, whereas a standard local `mongod` on `localhost:27017` runs as a standalone node and rejects transactions with error code `20` (*"Transaction numbers are only allowed on a replica set member or mongos"*).
- **How I caught it:** Inspected the local `localhost:27017` server configuration (`hello` command -> `STANDALONE`) when connecting MongoDB Compass.
- **How it was fixed:** Kept `session.withTransaction(...)` as the primary path for Replica Sets / Atlas, and added an automatic compensating-rollback fallback (`$inc: { stock: +qty }` on any failure) in `server/src/services/billing.ts` when `code === 20` occurs on standalone local MongoDB.

### Catch 4: Duplicate `itemId` Bypass & UTC Midnight Drift
- **What went wrong (potential bugs caught in design review):**
  1. Checking each bill line item one-by-one allows splitting `qty: 3` + `qty: 3` for the same `itemId` to sneak past a `stock: 5` check.
  2. Filtering Today's Sales by UTC `createdAt` groups sales between 12:00 AM and 5:30 AM IST into yesterday's total.
- **How it was fixed:** Aggregated duplicate `itemId` quantities before checking stock (`billing.ts`), added guarded `{ _id, stock: { $gte: qty } }` updates, and stored explicit local shop `businessDate` (`YYYY-MM-DD`).

### Catch 5: TypeScript Build Errors & Serverless Cold-Start Hang on Vercel
- **What went wrong:**
  1. Untyped `mongoose.models.Item || mongoose.model(...)` broke `.lean()` type inference, and `client/src/api.ts` lacked `vite-env.d.ts` for `import.meta.env`.
  2. In production on Vercel, initial page load fired **6 separate API calls** across US-East (`iad1`) to MongoDB Atlas in Mumbai (`ap-south-1`), plus `api/index.mjs` ran `syncIndexes()` on cold start and didn't reconnect if a container's DB socket had dropped — leaving users stuck on `"Loading counter..."`.
- **How I caught it:** `tsc --noEmit` caught the type issues immediately; testing the live Vercel URL (`https://shelfsmart-seven.vercel.app`) caught both the `connected: false` idle-wake bug on `/api/health` and the slow initial load.
- **How it was fixed:**
  - Typed `Model<ItemDocument>` / `Model<BillDocument>` and added `client/src/vite-env.d.ts`.
  - Updated `api/index.mjs` to check `getDatabaseHealth().connected` and reconnect if dropped, skipping per-boot `syncIndexes()`.
  - Added a single-request `GET /api/bootstrap` endpoint, pinned Vercel functions to Mumbai (`"regions": ["bom1"]`), added a 15s timeout + auto-retry in `App.tsx`, and replaced the GSAP opacity effect with CSS `@keyframes cardFadeUp`.

### Catch 6: WebView Print Preview Error & PDF Currency Glyph
- **What went wrong:** Calling `window.print()` directly inside embedded WebViews showed *"This app doesn't support print preview"*, and standard PDF Helvetica fonts cannot render the Unicode `₹` (`U+20B9`) symbol cleanly.
- **How it was fixed:** Built an in-app **Receipt Preview Modal** (`ReceiptModal.tsx`) with **Copy**, **Print**, and **Download PDF** (`jsPDF` using clean `Rs.` formatting).

---

## 4. What I Checked & Verified Myself

- **Database & Money Safety:** Verified all money values are stored in integer minor units (`paise`) to prevent floating-point rounding drift, CGST/SGST splits sum back to total GST down to the exact paisa, and retailer profit strictly excludes GST.
- **Automated Tests (`npm test`):** Ran all **9** Vitest + Supertest integration tests against `MongoMemoryReplSet` — covering item CRUD/validation, multi-item billing + price snapshots, atomic insufficient-stock rollback, duplicate-`itemId` bypass rejection, Today's summary (excluding yesterday via injected clock), Analytics & Forecast, Optional 18% GST, Buy/Sell margin profit, and Udhaar Khata settlement.
- **Typecheck & Build:** Verified `npm run typecheck` and `npm run build` pass with `0` errors.
- **Live End-to-End Verification:** Tested `https://shelfsmart-seven.vercel.app/` connected to MongoDB Atlas — verified fast `/api/bootstrap` load (`~0.53s`), live billing persistence across reloads, atomic `409` stock rejection with zero stock changes, Receipt Preview PDF download (`receipt-SS-20261214-0001.pdf`), mobile layout at `375×812`, and confirmed `server/.env` (secrets) is strictly gitignored and untracked.
