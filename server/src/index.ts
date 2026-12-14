import 'dotenv/config';
import { createApp } from './app.js';
import { connectDatabase } from './db.js';
import { seedStarterItemsIfEmpty } from './seed.js';

const PORT = Number(process.env.PORT ?? 4000);

async function bootstrap() {
  await connectDatabase();
  console.log('Connected to MongoDB');

  if (process.env.SKIP_AUTO_SEED !== '1') {
    const seeded = await seedStarterItemsIfEmpty();
    if (seeded > 0) {
      console.log(`Seeded ${seeded} starter shop items.`);
    }
  }

  const app = createApp({
    serveStatic: process.env.NODE_ENV === 'production',
  });

  app.listen(PORT, () => {
    console.log(`ShelfSmart Cloud API running at http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('[ShelfSmart Startup Error]', err instanceof Error ? err.message : err);
  process.exit(1);
});
