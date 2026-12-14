import { createApp } from '../server/dist/app.js';
import { connectDatabase, getDatabaseHealth } from '../server/dist/db.js';
import { seedStarterItemsIfEmpty } from '../server/dist/seed.js';

const app = createApp({ serveStatic: false });

let readyPromise = null;
let seededOnce = false;

async function ensureReady() {
  if (getDatabaseHealth().connected) return;

  if (!readyPromise) {
    readyPromise = (async () => {
      await connectDatabase();
      if (!seededOnce && process.env.SKIP_AUTO_SEED !== '1') {
        await seedStarterItemsIfEmpty();
        seededOnce = true;
      }
    })().finally(() => {
      readyPromise = null;
    });
  }
  return readyPromise;
}

export default async function handler(req, res) {
  await ensureReady();
  return app(req, res);
}
