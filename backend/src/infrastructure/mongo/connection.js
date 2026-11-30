import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { createMongoEventRepository, createMongoEnergyRepository, createMongoNotificationRepository } from './repositories.js';
import { createGridFsMediaStore } from './gridfsMediaStore.js';
import { createLocalDocumentStore } from '../local/localDocumentStore.js';

/**
 * ที่เก็บข้อมูลชั่วคราวและไฟล์สื่อ:
 *   MONGO_URL ตั้งไว้ -> MongoDB จริง | ไม่ตั้ง -> พยายามเปิด MongoDB ในตัว | ไม่ได้ -> ไฟล์ในเครื่อง (เฉพาะทดลอง)
 * เหตุการณ์/พลังงาน (TTL) และรูป/วิดีโอ (GridFS) อยู่ใน MongoDB ทั้งหมด
 */
export async function openDocumentStore(config) {
  try {
    let uri = config.mongoUrl;
    if (!uri && config.embeddedMongo) {
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      const dbPath = path.join(config.dataDir, 'mongo');
      fs.mkdirSync(dbPath, { recursive: true });
      const srv = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger' } });
      uri = srv.getUri('smarthome');
      console.log('[mongo] ใช้ MongoDB ในตัว ->', dbPath);
    }
    if (uri) {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
      console.log('[mongo] เชื่อมต่อ MongoDB สำเร็จ (เหตุการณ์ พลังงาน รูป วิดีโอ)');
      const store = {
        kind: 'mongodb',
        events: createMongoEventRepository(config),
        energy: createMongoEnergyRepository(config),
        notifications: createMongoNotificationRepository(),
        media: createGridFsMediaStore(),
        close: () => mongoose.disconnect(),
      };
      await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes().catch((e) => console.warn('[mongo] index', m.modelName, e.message))));
      return store;
    }
  } catch (e) {
    console.warn('[mongo] ใช้ MongoDB ไม่ได้:', e.message);
  }
  console.warn('[mongo] สำรองเป็นไฟล์ในเครื่อง (ไม่ใช่ MongoDB) — ตั้ง MONGO_URL ใน .env เพื่อเก็บรูป/วิดีโอใน MongoDB จริง');
  return createLocalDocumentStore(config);
}
