import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDatabase, rupeesToPaise } from './db.js';
import { ItemModel } from './models/Item.js';

const STARTER_ITEMS = [
  { id: '660000000000000000000001', name: 'Tata Salt 1\u00A0kg', price: 28, stock: 24 },
  { id: '660000000000000000000002', name: 'Amul Taaza Milk 500\u00A0ml', price: 27, stock: 6 },
  { id: '660000000000000000000003', name: 'Fortune Sunflower Oil 1\u00A0L', price: 148, stock: 11 },
  { id: '660000000000000000000004', name: 'Aashirvaad Atta 5\u00A0kg', price: 245, stock: 4 },
  { id: '660000000000000000000005', name: 'Parle-G Gold Biscuits', price: 20, stock: 32 },
  { id: '660000000000000000000006', name: 'Red Label Tea 250\u00A0g', price: 142, stock: 3 },
  { id: '660000000000000000000007', name: 'Maggi Masala 4-Pack', price: 56, stock: 15 },
  { id: '660000000000000000000008', name: 'Colgate Strong Teeth 100\u00A0g', price: 68, stock: 2 },
  { id: '660000000000000000000009', name: 'Dairy Milk Silk 60\u00A0g', price: 85, stock: 5 },
  { id: '660000000000000000000010', name: 'Surf Excel Quick Wash 500\u00A0g', price: 110, stock: 9 },
];

export async function seedStarterItemsIfEmpty(): Promise<number> {
  const count = await ItemModel.countDocuments();
  if (count > 0) return 0;

  let inserted = 0;
  for (const item of STARTER_ITEMS) {
    await ItemModel.create({
      _id: new mongoose.Types.ObjectId(item.id),
      name: item.name,
      nameLower: item.name.toLowerCase(),
      pricePaise: rupeesToPaise(item.price),
      stock: item.stock,
    });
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
