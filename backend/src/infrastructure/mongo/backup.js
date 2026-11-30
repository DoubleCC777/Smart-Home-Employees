import mongoose from 'mongoose';
import { EJSON } from 'bson';

// สำรอง/กู้คืนคอลเลกชันของ MongoDB ยกเว้นไฟล์สื่อ (GridFS: fs.files / fs.chunks) — รูป/คลิปใหญ่ ให้สำรองด้วย mongodump แยกต่างหาก
const skip = (name) => name.startsWith('system.') || name.startsWith('fs.');

export function createMongoBackup() {
  const db = () => mongoose.connection.db;
  return {
    async dump() {
      const out = {};
      for (const c of await db().listCollections().toArray()) {
        if (skip(c.name)) continue;
        out[c.name] = EJSON.stringify(await db().collection(c.name).find({}).toArray());
      }
      return out;
    },
    async restore(data) {
      for (const [name, text] of Object.entries(data || {})) {
        if (skip(name)) continue;
        const docs = EJSON.parse(text);
        await db().collection(name).deleteMany({});
        if (docs.length) await db().collection(name).insertMany(docs);
      }
      return Object.keys(data || {}).length;
    },
  };
}
