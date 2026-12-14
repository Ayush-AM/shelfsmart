# AI_LOG.md

An honest log of how AI coding tools were used to design, build, test, and verify **ShelfSmart Cloud**.

---

## 1. Tools Used & What For

| Tool | Role in this project |
| --- | --- |
| **Antigravity (Gemini)** | Cloud architecture planning, Mongoose schema & ACID transaction implementation, `MongoMemoryReplSet` test suite, React frontend (`Slate Atelier` theme), and deployment docs (`Render`, `Vercel`, `MongoDB Atlas`). |
| **TypeScript (`tsc`) & Vitest** | Automated static type-checking and replica-set transaction tests. |

---

## 2. Key Prompts & Instructions

1. **Cloud & React-only architecture**
   > Build ShelfSmart in a standalone folder with React on the frontend and a Node.js + Express + Mongoose backend connected properly to MongoDB Atlas, including environment configuration and cloud deployment docs.
2. **Strict stock atomicity in MongoDB**
   > Implement multi-item billing so saving reduces stock and any item shortage rejects the whole bill with zero partial changes.
3. **Distinct UI architecture (Hallmark Anti-AI-Slop)**
   > Design a distinct theme and layout (`slate-atelier` OKLCH palette, `cloud-counter-cockpit` layout with live MongoDB status indicator) with zero inline colors/fonts, zero fabricated metrics, and full mobile responsiveness down to 320px.

---

## 3. Where the AI Was Wrong or Unsafe — and How It Was Caught & Fixed

### Catch 1: MongoDB standalone servers cannot run multi-document ACID transactions
- **What happened:** Standard in-memory MongoDB (`MongoMemoryServer`) boots a standalone `mongod` instance by default, where `session.withTransaction(...)` fails with *"Transaction numbers are only allowed on a replica set member or mongos"*.
- **How it was caught:** Reviewing transaction support requirements before writing the test harness.
- **Fix:** Configured the Vitest suite in `server/src/app.test.ts` to boot `MongoMemoryReplSet` (a single-node replica set with `wiredTiger`), ensuring tests exercise real MongoDB ACID multi-document rollbacks identical to MongoDB Atlas.

### Catch 2: Case-insensitive item uniqueness across MongoDB collations
- **What happened:** Relying solely on `{ unique: true }` on `name` allows `"Tata Salt"` and `"tata salt"` as two separate documents in MongoDB unless every query passes a matching collation.
- **Fix:** Added a normalized `nameLower` field populated in a Mongoose `pre('validate')` hook with `{ unique: true, index: true }` so case-insensitive uniqueness is guaranteed regardless of query collation.

### Catch 3: Duplicate `itemId` lines in one bill & UTC midnight drift
- **Fix:** Aggregated duplicate `itemId` entries before checking stock in `server/src/services/billing.ts`, used guarded `findOneAndUpdate({ _id, stock: { $gte: quantity } })` inside `withTransaction`, and stored local shop `businessDate` (`YYYY-MM-DD`) so Today's Summary matches the shop's local day rather than UTC.

---

## 4. What I Checked & Verified Myself

- Verified all Mongoose schemas (`Item`, `Bill`), indexes (`nameLower`, `{ stock: 1, nameLower: 1 }`, `businessDate`), and `session.endSession()` cleanup in `finally`.
- Ran `npm run typecheck`, `npm test` (real MongoDB ReplicaSet transactions), and `npm run build` cleanly.
- Checked `server/.env.example`, `client/.env.example`, `render.yaml`, and `client/vercel.json` to ensure zero secrets are committed and `.gitignore` excludes all `.env` files.
