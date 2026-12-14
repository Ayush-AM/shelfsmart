# Cloud Deployment Guide (MongoDB Atlas + Render + Vercel)

ShelfSmart Cloud is ready to deploy across free cloud tiers with zero code changes.

---

## Step 1: Set Up MongoDB Atlas (Free M0 Cluster)

1. Sign in at [cloud.mongodb.com](https://cloud.mongodb.com) and create a free **M0** cluster (MongoDB Atlas clusters are replica sets by default, so ACID multi-document transactions work out of the box).
2. Under **Database Access**, create a database user with **Read and write to any database** permissions and save the username/password.
3. Under **Network Access**, allow access from your Render outbound IPs (or `0.0.0.0/0` during initial testing, restricted later if needed).
4. Click **Connect -> Drivers** and copy your connection string:
   ```text
   mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/shelfsmart?retryWrites=true&w=majority
   ```

---

## Step 2: Deploy the Backend API on Render

This repo includes [render.yaml](../render.yaml) at the root.

1. Push `shelfsmart-cloud` to a GitHub repository.
2. In Render, choose **New -> Blueprint** (or **New -> Web Service** with `Root Directory: server`, `Build Command: npm install && npm run build`, `Start Command: npm start`).
3. Add the required environment variables:
   - `MONGODB_URI`: your MongoDB Atlas connection string from Step 1
   - `CORS_ORIGIN`: your Vercel frontend URL (e.g. `https://shelfsmart-cloud.vercel.app`)
   - `NODE_ENV`: `production`
4. Verify deployment by visiting `https://<your-render-service>.onrender.com/api/health` and confirming `"connected": true`.

---

## Step 3: Deploy the React Frontend on Vercel

1. In Vercel, import the same GitHub repository and set **Root Directory** to `client`.
2. Framework preset: **Vite** (`npm run build`, output directory `dist`). `client/vercel.json` is already included for SPA routing.
3. Add environment variable:
   - `VITE_API_URL`: `https://<your-render-service>.onrender.com` (no trailing slash)
4. Deploy. Open your Vercel URL and confirm the top-right pill reads **MongoDB Connected**.
