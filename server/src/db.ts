import mongoose from 'mongoose';

export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function paiseToRupees(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export async function connectDatabase(uri?: string): Promise<typeof mongoose> {
  const resolvedUri = (uri ?? process.env.MONGODB_URI)?.trim();
  if (!resolvedUri) {
    throw new Error(
      'MONGODB_URI is not set. Copy server/.env.example to server/.env and add your MongoDB Atlas connection string.',
    );
  }

  return mongoose.connect(resolvedUri, {
    serverSelectionTimeoutMS: 10_000,
  });
}

export function getDatabaseHealth(): {
  connected: boolean;
  readyState: number;
  host: string | null;
  dbName: string | null;
} {
  const conn = mongoose.connection;
  const connected = conn.readyState === 1;
  return {
    connected,
    readyState: conn.readyState,
    host: connected ? conn.host || null : null,
    dbName: connected ? conn.name || null : null,
  };
}
