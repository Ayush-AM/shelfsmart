# Cloud Deployment Guide (MongoDB Atlas + Vercel / Render)

ShelfSmart can be deployed either as a **single unified Vercel project** (recommended — serves both the React app and Express serverless API) or as **split services** (Render backend + Vercel frontend).

---

## Step 1: Set Up MongoDB Atlas (Free M0 Cluster)

1. Sign in at [cloud.mongodb.com](https://cloud.mongodb.com) and create a free **M0** cluster (MongoDB Atlas clusters are replica sets by default, so ACID multi-document transactions work out of the box).
2. Under **Database Access**, create a database user with **Read and write to any database** permissions.
3. Under **Network Access**, allow `0.0.0.0/0` (or your backend's outbound IPs).
4. Click **Connect -> Drivers** and copy your connection string:
   ```text
   mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/shelfsmart?retryWrites=true&w=majority
   ```

---

## Option A (Recommended): Unified Full-Stack Deployment on Vercel

The repository root already includes [vercel.json](../vercel.json) and [api/index.mjs](../api/index.mjs).

1. Import `https://github.com/Ayush-AM/shelfsmart` in Vercel (keep Root Directory at `.`).
2. Add these environment variables in Vercel Project Settings:
   - `MONGODB_URI`: your MongoDB Atlas connection string from Step 1
   - `GEMINI_API_KEY`: *(optional)* your Gemini API key for AI stock forecasts
   - `GEMINI_MODEL`: `gemini-3.5-flash-lite`
   - `NODE_ENV`: `production`
3. Deploy. Verify `/api/health` returns `"status": "ok"` and `"connected": true`, then open the root URL to start billing.

---

## Option B: Split Deployment (Render Backend + Vercel Frontend)

### Backend on Render (`render.yaml` included)
1. In Render, choose **New -> Blueprint** (or **Web Service** with `Root Directory: server`, `Build Command: npm install && npm run build`, `Start Command: npm start`).
2. Set `MONGODB_URI`, `CORS_ORIGIN` (your Vercel URL), `NODE_ENV=production`, and optional `GEMINI_API_KEY`.
3. Verify `https://<your-render-service>.onrender.com/api/health` returns `"connected": true`.

### Frontend on Vercel
1. Import the repo in Vercel with **Root Directory** set to `client` (Framework: **Vite**, output `dist`, SPA rewrites in `client/vercel.json`).
2. Set `VITE_API_URL=https://<your-render-service>.onrender.com` (no trailing slash) and deploy.
