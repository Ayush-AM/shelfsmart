import mongoose from 'mongoose';
import { paiseToRupees, rupeesToPaise } from '../db.js';
import { AppError } from '../errors.js';
import { ItemModel, type ItemDocument } from '../models/Item.js';
import type { ItemDTO } from '../types.js';

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export function mapItemDoc(doc: {
  _id: mongoose.Types.ObjectId;
  name: string;
  costPricePaise?: number;
  pricePaise: number;
  stock: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}): ItemDTO {
  const costPricePaise = doc.costPricePaise ?? 0;
  const marginPaise = doc.pricePaise - costPricePaise;
  const marginPercent =
    doc.pricePaise > 0
      ? Number(((marginPaise / doc.pricePaise) * 100).toFixed(1))
      : 0;

  return {
    id: doc._id.toString(),
    name: doc.name,
    costPrice: paiseToRupees(costPricePaise),
    costPricePaise,
    price: paiseToRupees(doc.pricePaise),
    pricePaise: doc.pricePaise,
    margin: paiseToRupees(marginPaise),
    marginPercent,
    stock: doc.stock,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt),
  };
}

export async function listItems(query?: string): Promise<ItemDTO[]> {
  const trimmed = query?.trim();
  const filter = trimmed
    ? { name: { $regex: escapeRegex(trimmed), $options: 'i' } }
    : {};

  const docs = await ItemModel.find(filter)
    .sort({ nameLower: 1 })
    .lean();

  return docs.map(mapItemDoc);
}

export async function getItemById(id: string): Promise<ItemDTO | null> {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'INVALID_ID', 'Item ID must be a valid MongoDB ObjectId.');
  }

  const doc = await ItemModel.findById(id).lean();
  return doc ? mapItemDoc(doc) : null;
}

export async function createItem(input: {
  name: string;
  costPrice?: number;
  price: number;
  stock: number;
}): Promise<ItemDTO> {
  const cleanName = input.name.trim();
  const costPricePaise = rupeesToPaise(input.costPrice ?? 0);
  const pricePaise = rupeesToPaise(input.price);

  try {
    const created = await ItemModel.create({
      name: cleanName,
      nameLower: cleanName.toLowerCase(),
      costPricePaise,
      pricePaise,
      stock: input.stock,
    });
    return mapItemDoc(created.toObject() as ItemDocument);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new AppError(
        409,
        'DUPLICATE_ITEM',
        `An item named "${cleanName}" already exists.`,
      );
    }
    throw err;
  }
}

export async function updateItem(
  id: string,
  input: { name?: string; costPrice?: number; price?: number; stock?: number },
): Promise<ItemDTO> {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'INVALID_ID', 'Item ID must be a valid MongoDB ObjectId.');
  }

  const existing = await ItemModel.findById(id);
  if (!existing) {
    throw new AppError(404, 'ITEM_NOT_FOUND', `Item #${id} not found.`);
  }

  if (input.name !== undefined) {
    existing.name = input.name.trim();
    existing.nameLower = existing.name.toLowerCase();
  }
  if (input.costPrice !== undefined) {
    existing.costPricePaise = rupeesToPaise(input.costPrice);
  }
  if (input.price !== undefined) {
    existing.pricePaise = rupeesToPaise(input.price);
  }
  if (input.stock !== undefined) {
    existing.stock = input.stock;
  }

  try {
    const saved = await existing.save();
    return mapItemDoc(saved.toObject() as ItemDocument);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new AppError(
        409,
        'DUPLICATE_ITEM',
        `Another item named "${existing.name}" already exists.`,
      );
    }
    throw err;
  }
}

export async function getLowestStockItems(limit = 5): Promise<ItemDTO[]> {
  const docs = await ItemModel.find({})
    .sort({ stock: 1, nameLower: 1 })
    .limit(limit)
    .lean();

  return docs.map(mapItemDoc);
}
