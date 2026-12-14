import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDatabase } from './db.js';
import { ItemModel } from './models/Item.js';
import { createItem } from './services/inventory.js';

const STARTER_ITEMS = [
  { name: 'Tata Salt 1 kg', price: 28, stock: 24 },
  { name: 'Amul Taaza Milk 500 ml', price: 27, stock: 6 },
  { name: 'Fortune Sunflower Oil 1 L', price: 148, stock: 11 },
  { name: 'Aashirvaad Atta 5 kg', price: 245, stock: 4 },
  { name: 'Parle-G Gold Biscuits', price: 20, stock: 32 },
  { name: 'Red Label Tea 250 g', price: 142, stock: 3 },
  { name: 'Maggi Masala 4-Pack', price: 56, stock: 15 },
  { name: 'Colgate Strong Teeth 100 g', price: 68, stock: 2 },
  { name: 'Dairy Milk Silk 60 g', price: 85, stock: 5 },
  { name: 'Surf Excel Quick Wash 500 g', price: 110, stock: 9 },
];

export async function seedStarterItemsIfEmpty(): Promise<number> {
  const count = await ItemModel.countDocuments();
  if (count > 0) return 0;

  let inserted = 0;
  for (const item of STARTER_ITEMS) {
    await createItem(item);
    inserted += 1;
  }
  return inserted;
}

const isDirectRun =
  process.argv[1] !== undefined &&
  fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectRun) {
  connectDatabase()
    .then(async () => {
      const inserted = await seedStarterItemsIfEmpty();
      console.log(
        inserted > 0
          ? `Seeded ${inserted} starter shop items into MongoDB.`
          : 'MongoDB already contains items; skipped seeding.',
      );
      await mongoose.disconnect();
    })
    .catch((err) => {
      console.error('[Seed Error]', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
