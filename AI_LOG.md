# AI_LOG.md

An honest log of how AI coding tools were used to design, build, test, and verify **ShelfSmart Cloud**.

---

## 1. Tools Used & What For

| Tool | Role in this project |
| --- | --- |
| **Antigravity (Gemini)** | Cloud architecture planning, Mongoose schemas & ACID transaction implementation, `MongoMemoryReplSet` test suite, React frontend (`Slate Atelier` theme), Insights analytics & Gemini stock forecast integration, Optional GST billing, and deployment docs (`Render`, `Vercel`, `MongoDB Atlas`). |
| **Google GenAI SDK (`@google/genai`)** | Server-side AI stock restock predictions (`gemini-3.5-flash-lite` / `gemini-3.6-flash` with deterministic velocity fallback). |
| **TypeScript (`tsc`) & Vitest** | Automated static type-checking (`tsc --noEmit`) and 7 MongoDB ReplicaSet integration tests. |

---

## 2. Key Prompts & Instructions

1. **Cloud & React-only architecture**
   > Build ShelfSmart in a standalone folder with React on the frontend and a Node.js + Express + Mongoose backend connected properly to MongoDB Atlas, including environment configuration and cloud deployment docs.
2. **Strict stock atomicity in MongoDB**
   > Implement multi-item billing so saving reduces stock and any item shortage rejects the whole bill with zero partial changes.
3. **Shopkeeper-first UI (no engineering jargon on dashboard)**
   > Remove all technical/database wording (`MongoDB Connected`, `ACID`, `Cloud`, `API`) from the live dashboard so it reads like a clean retail shop app.
4. **Insights analytics, Gemini stock forecast & counter extras**
   > Add a dedicated Analytics/Insights page with AI stock prediction using a Gemini API key, stock reports, CSV export, and printable receipts.
5. **Optional GST slot**
   > Add an optional GST toggle on the counter bill (5% / 12% / 18% / 28% or custom %) so the operator can choose whether to apply GST with CGST/SGST breakdown.

---

## 3. Where the AI Was Wrong or Unsafe — and How It Was Caught & Fixed

### Catch 1: Deprecated / unavailable Gemini model IDs (`404` & `503`)
- **What happened:** The AI initially configured `gemini-3-flash-preview` and `gemini-2.5-flash` for `/api/forecast`. When tested live against the server, both returned `404 NOT_FOUND` for this API key/version.
- **How it was caught:** Inspecting live server logs during dev execution and running `ai.models.list()` against the SDK.
- **Fix:** Updated `server/src/services/forecast.ts` and `server/.env` to use the live `gemini-3.5-flash-lite` model (with `gemini-3.6-flash` and `gemini-3.5-flash` fallbacks, plus a deterministic velocity-based fallback whenever Gemini returns transient `503 UNAVAILABLE` high-demand errors).

### Catch 2: Stale starter item IDs & proxy errors causing `"Could not save bill"` on dev restart
- **What happened:** In local dev without `MONGODB_URI`, seeding generated fresh random `ObjectId`s on every server restart. Any already-open browser tab holding old IDs (or hitting Vite during a `tsx watch` restart) failed `POST /api/bills` and displayed a generic `"Could not save bill. Please try again."` banner.
- **How it was caught:** Observed directly in a live screenshot when clicking **Save Bill** on the counter.
- **Fix:** Assigned deterministic `ObjectId`s (`660000000000000000000001`–`010`) in `server/src/seed.ts`, distinguished non-JSON proxy startup errors in `client/src/api.ts`, and added automatic shelf refresh + recovery in `CounterView.tsx` on `ITEM_NOT_FOUND`.

### Catch 3: MongoDB standalone servers cannot run multi-document ACID transactions
- **What happened:** Standard in-memory `MongoMemoryServer` boots a standalone `mongod`, where `session.withTransaction(...)` fails with *"Transaction numbers are only allowed on a replica set member or mongos"*.
- **Fix:** Configured `server/src/app.test.ts` (and the local dev fallback in `server/src/index.ts`) to boot `MongoMemoryReplSet` with `wiredTiger` so tests and local dev execute real MongoDB ACID rollbacks identical to MongoDB Atlas.

### Catch 4: TypeScript strict errors on Mongoose `.lean()` & Vite `import.meta.env`
- **What happened:** Untyped `mongoose.models.Item || mongoose.model(...)` erased schema types on `.lean()` queries, and `client/src/api.ts` failed `tsc` on `import.meta.env.VITE_API_URL`.
- **Fix:** Caught via `npm run typecheck`, typed `Model<ItemDocument>` / `Model<BillDocument>` explicitly, and added `client/src/vite-env.d.ts`.

### Catch 5: Case-insensitive uniqueness, duplicate `itemId` bypass, & UI jargon
- **Fix:** Enforced case-insensitive item names via a `nameLower` unique index (`pre('validate')`), aggregated duplicate `itemId` lines before checking stock, used local `businessDate` (`YYYY-MM-DD`) instead of UTC for Today's Summary, and stripped technical labels (`MongoDB Connected`, `ACID`, `Cloud`) from the UI.

---

## 4. What I Checked & Verified Myself

- Verified all Mongoose schemas (`Item`, `Bill` with optional `subtotalPaise`, `gstRate`, `gstAmountPaise`), indexes (`nameLower`, `{ stock: 1, nameLower: 1 }`, `businessDate`), and `session.endSession()` cleanup.
- Ran `npm run typecheck`, `npm test` (**7/7** passing MongoDB ReplicaSet tests including atomic rollback, duplicate-line bypass, analytics/forecast, and optional 18% GST CGST/SGST split), and `npm run build` cleanly.
- Verified live in the browser (`http://localhost:5174`): Counter billing (`₹313.00` & `5%` GST `₹155.40` bills), atomic stock deduction, Print Receipt button, Insights KPIs & Smart Stock Forecast, CSV export, and zero technical jargon or console errors.
- Verified `git status` confirms `server/.env` (containing `GEMINI_API_KEY`) is strictly gitignored and never committed.
