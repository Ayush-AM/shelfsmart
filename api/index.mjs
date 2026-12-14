import { createApp } from '../server/dist/app.js';
import { connectDatabase } from '../server/dist/db.js';
import { BillModel } from '../server/dist/models/Bill.js';
import { ItemModel } from '../server/dist/models/Item.js';
import { seedStarterItemsIfEmpty } from '../server/dist/seed.js';

const app = createApp({ serveStatic: false });

let readyPromise = null;

async function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await connectDatabase();
      await Promise.all([ItemModel.syncIndexes(), BillModel.syncIndexes()]);
      if (process.env.SKIP_AUTO_SEED !== '1') {
        await seedStarterItemsIfEmpty();
      }
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

export default async function handler(req, res) {
  await ensureReady();
  return app(req, res);
}
