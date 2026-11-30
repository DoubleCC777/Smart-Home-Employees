import mongoose from 'mongoose';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { tooLarge } from '../../domain/errors.js';

// เก็บรูปและวิดีโอใน MongoDB GridFS (bucket "media") แบ่งไฟล์เป็นชิ้นเล็ก รองรับไฟล์ใหญ่และการเลื่อนดู (Range)
const { ObjectId } = mongoose.mongo;
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'media' });
const files = () => mongoose.connection.db.collection('media.files');
const toOid = (id) => { try { return new ObjectId(String(id)); } catch { return null; } };
const toMeta = (f) => f && ({ id: String(f._id), size: f.length, contentType: f.metadata?.contentType, metadata: f.metadata || {}, uploadedAt: f.uploadDate });

export function createGridFsMediaStore() {
  return {
    async save({ stream, filename, contentType, metadata, maxBytes }) {
      const up = bucket().openUploadStream(filename || 'upload', { metadata: { ...metadata, contentType } });
      let size = 0;
      const counter = new Transform({
        transform(chunk, _enc, cb) {
          size += chunk.length;
          if (size > maxBytes) return cb(tooLarge(`ไฟล์ใหญ่เกิน ${Math.round(maxBytes / 1048576)} MB`));
          cb(null, chunk);
        },
      });
      try { await pipeline(stream, counter, up); }
      catch (e) { await up.abort().catch(() => {}); throw e; }
      return { id: String(up.id), size };
    },
    async stat(id) { const oid = toOid(id); return oid ? toMeta(await files().findOne({ _id: oid })) : null; },
    read(id, { start, end } = {}) {
      const opts = start === undefined ? {} : { start, end: end + 1 }; // GridFS: end ไม่รวมไบต์สุดท้าย
      return bucket().openDownloadStream(toOid(id), opts);
    },
    async remove(id) { const oid = toOid(id); if (oid) await bucket().delete(oid).catch(() => {}); },
    async listOlderThan(date) { return (await files().find({ uploadDate: { $lt: date } }).toArray()).map(toMeta); },
  };
}
