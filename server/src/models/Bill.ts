import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose';

const billLineItemSchema = new Schema(
  {
    itemId: {
      type: Schema.Types.ObjectId,
      ref: 'Item',
      required: true,
    },
    itemName: {
      type: String,
      required: true,
      trim: true,
    },
    unitCostPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    unitPricePaise: {
      type: Number,
      required: true,
      min: 0,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    lineTotalPaise: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false },
);

const billSchema = new Schema(
  {
    billNumber: {
      type: String,
      required: true,
      unique: true,
    },
    customerName: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    gstRate: {
      type: Number,
      default: 0,
      min: 0,
      max: 28,
    },
    gstAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    profitPaise: {
      type: Number,
      default: 0,
    },
    paymentMode: {
      type: String,
      enum: ['cash', 'upi', 'udhaar'],
      default: 'cash',
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ['paid', 'pending'],
      default: 'paid',
      index: true,
    },
    settledAt: {
      type: Date,
      default: null,
    },
    settledVia: {
      type: String,
      enum: ['cash', 'upi', null],
      default: null,
    },
    businessDate: {
      type: String,
      required: true,
      index: true,
    },
    items: {
      type: [billLineItemSchema],
      required: true,
      validate: {
        validator: (val: unknown[]) => Array.isArray(val) && val.length > 0,
        message: 'A bill must include at least one item',
      },
    },
  },
  {
    timestamps: true,
  },
);

export type BillDocument = InferSchemaType<typeof billSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const BillModel: Model<BillDocument> =
  (mongoose.models.Bill as Model<BillDocument> | undefined) ??
  mongoose.model<BillDocument>('Bill', billSchema);
