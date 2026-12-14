import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const itemSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    nameLower: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    costPricePaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    pricePaise: {
      type: Number,
      required: true,
      min: 0,
    },
    stock: {
      type: Number,
      required: true,
      min: 0,
      index: true,
    },
  },
  {
    timestamps: true,
  },
);

itemSchema.pre('validate', function syncNameLower(next) {
  if (this.name) {
    this.name = this.name.trim();
    this.nameLower = this.name.toLowerCase();
  }
  next();
});

itemSchema.index({ stock: 1, nameLower: 1 });

export type ItemDocument = InferSchemaType<typeof itemSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ItemModel: Model<ItemDocument> =
  (mongoose.models.Item as Model<ItemDocument> | undefined) ??
  mongoose.model<ItemDocument>('Item', itemSchema);
