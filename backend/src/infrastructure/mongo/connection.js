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
  let srv = null;
  try {
    let uri = config.mongoUrl;
    if (!uri && config.embeddedMongo) {
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      const dbPath = path.join(config.dataDir, 'mongo');
      fs.mkdirSync(dbPath, { recursive: true });
      // launchTimeout: ถ้ารอบก่อนปิดไม่เรียบร้อย mongod ต้องกู้ journal ก่อน (เคยใช้ ~8 วินาที)
      // ค่าเริ่มต้น 10 วินาทีไม่พอ แล้วระบบจะหันไปใช้ไฟล์ว่างแทน ทำให้เหตุการณ์/พลังงาน/แจ้งเตือนไม่ขึ้น
      srv = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger', launchTimeout: 90_000 } });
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
        close: async () => {
          if (srv) {
            // สั่ง mongod ในตัวปิดตัวเองอย่างเรียบร้อย (เขียน checkpoint) ก่อนตัดการเชื่อมต่อ
            // ถ้าไม่ทำ mongod จะถูกฆ่าตอนโปรเซสจบ -> รอบหน้าต้องกู้ journal นานและเสี่ยงข้อมูลเสีย
            try { await mongoose.connection.db.admin().command({ shutdown: 1 }); } catch { /* ปิดแล้วการเชื่อมต่อจะขาด เป็นเรื่องปกติ */ }
            await mongoose.disconnect().catch(() => {});
            await srv.stop({ doCleanup: false, force: false }).catch(() => {});
            return;
          }
          await mongoose.disconnect();
        },
      };
      await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes().catch((e) => console.warn('[mongo] index', m.modelName, e.message))));
      return store;
    }
  } catch (e) {
    console.warn('[mongo] ใช้ MongoDB ไม่ได้:', e.message);
    await srv?.stop({ doCleanup: false }).catch(() => {});
  }
  console.warn('[mongo] สำรองเป็นไฟล์ในเครื่อง (ไม่ใช่ MongoDB) — ตั้ง MONGO_URL ใน .env เพื่อเก็บรูป/วิดีโอใน MongoDB จริง');
  return createLocalDocumentStore(config);
}
