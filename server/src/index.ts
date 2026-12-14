import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDatabase } from './db.js';
import { BillModel } from './models/Bill.js';
import { ItemModel } from './models/Item.js';
import { seedStarterItemsIfEmpty } from './seed.js';

const PORT = Number(process.env.PORT ?? 4001);

async function bootstrap() {
  let uri = process.env.MONGODB_URI?.trim();
  let devReplSet: { stop: () => Promise<boolean> } | null = null;

  if (!uri && process.env.NODE_ENV !== 'production') {
    const { MongoMemoryReplSet } = await import('mongodb-memory-server');
    const replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    devReplSet = replSet;
    uri = replSet.getUri();
    console.log(
      'Connected to local in-memory MongoDB ReplicaSet (set MONGODB_URI in server/.env to use MongoDB Atlas)',
    );
  }

  await connectDatabase(uri);
  await Promise.all([ItemModel.syncIndexes(), BillModel.syncIndexes()]);
  if (process.env.MONGODB_URI?.trim()) {
    console.log('Connected to MongoDB');
  }

  if (process.env.SKIP_AUTO_SEED !== '1') {
    const seeded = await seedStarterItemsIfEmpty();
    if (seeded > 0) {
      console.log(`Seeded ${seeded} starter shop items.`);
    }
  }

  const app = createApp({
    serveStatic: process.env.NODE_ENV === 'production',
  });

  const server = app.listen(PORT, () => {
    console.log(`ShelfSmart Cloud API running at http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    server.close();
    await mongoose.disconnect().catch(() => {});
    if (devReplSet) {
      await devReplSet.stop().catch(() => {});
    }
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('[ShelfSmart Startup Error]', err instanceof Error ? err.message : err);
  process.exit(1);
});
