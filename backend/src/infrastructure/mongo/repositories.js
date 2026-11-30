import mongoose from 'mongoose';
import { dayKey, hourOf, dayStart } from '../shared/time.js';

const DAY = 86400;
const modelOnce = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);
const plain = (d) => (d ? { ...d, _id: String(d._id) } : null);
const oid = (id) => (mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(String(id)) : null);

// ---------------------------------------------------------------- เหตุการณ์ (ชั่วคราว ลบอัตโนมัติตาม EVENT_TTL_DAYS)
export function createMongoEventRepository(config) {
  const schema = new mongoose.Schema({
    houseId: { type: String, index: true },
    type: { type: String, index: true },
    severity: String,
    deviceId: String,
    camera: String,
    data: mongoose.Schema.Types.Mixed,
    snapshotMediaId: String,
    clipMediaId: String,
    ackAt: Date,
    ackBy: String,
    at: { type: Date, default: Date.now, expires: config.eventTtlDays * DAY },
  });
  schema.index({ houseId: 1, at: -1 });
  const Event = modelOnce('Event', schema);

  return {
    add: async (doc) => plain((await Event.create(doc)).toObject()),
    addMany: async (docs) => (await Event.insertMany(docs, { lean: true })).map((d) => String(d._id)),
    async list(houseId, { types, from, to, deviceId, hasMedia, unacked, before, limit = 50 } = {}) {
      const f = { houseId };
      if (types?.length) f.type = { $in: types };
      if (deviceId) f.deviceId = deviceId;
      if (hasMedia) f.$or = [{ snapshotMediaId: { $exists: true, $ne: null } }, { clipMediaId: { $exists: true, $ne: null } }];
      if (unacked) f.ackAt = null;
      const at = {};
      if (from) at.$gte = new Date(from);
      if (to) at.$lt = new Date(to);
      if (before) at.$lt = new Date(before);
      if (Object.keys(at).length) f.at = at;
      return (await Event.find(f).sort({ at: -1 }).limit(Math.min(limit, 200)).lean()).map(plain);
    },
    findById: async (id) => (oid(id) ? plain(await Event.findById(id).lean()) : null),
    countSince: (date) => Event.countDocuments({ at: { $gt: date } }),
    countByType: async (houseId, since) => Object.fromEntries((await Event.aggregate([
      { $match: { houseId, at: { $gte: since } } }, { $group: { _id: '$type', n: { $sum: 1 } } },
    ])).map((r) => [r._id, r.n])),
    countByDay: async (since, houseId) => (await Event.aggregate([
      { $match: { at: { $gte: since }, ...(houseId ? { houseId } : {}) } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: 'Asia/Bangkok' } }, n: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])).map((r) => ({ date: r._id, n: r.n })),
    unackedCount: (houseId) => Event.countDocuments({ houseId, ackAt: null, severity: { $in: ['warning', 'critical'] } }),
    attachMedia: async (id, kind, mediaId) => {
      if (oid(id)) await Event.updateOne({ _id: id }, { [kind === 'snapshot' ? 'snapshotMediaId' : 'clipMediaId']: mediaId });
    },
    ack: async (id, userId) => { if (oid(id)) await Event.updateOne({ _id: id }, { ackAt: new Date(), ackBy: userId }); },
    ackAll: (houseId, userId) => Event.updateMany({ houseId, ackAt: null }, { ackAt: new Date(), ackBy: userId }),
    async latestSnapshots(houseId, limit = 12) {
      return (await Event.find({ houseId, snapshotMediaId: { $ne: null } }).sort({ at: -1 }).limit(limit).lean()).map(plain);
    },
  };
}

// ---------------------------------------------------------------- พลังงาน (bucket รายวัน 1 เอกสาร/บ้าน/วัน มีค่ารายชั่วโมง 24 ช่อง)
export function createMongoEnergyRepository(config) {
  const schema = new mongoose.Schema({
    houseId: String,
    date: String,                         // YYYY-MM-DD (เวลาไทย)
    h: mongoose.Schema.Types.Mixed,       // { "0": { l, s }, ..., "23": { l, s } }
    load: { type: Number, default: 0 },
    solar: { type: Number, default: 0 },
    day: { type: Date, expires: config.energyTtlDays * DAY },
  });
  schema.index({ houseId: 1, date: 1 }, { unique: true });
  const Energy = modelOnce('EnergyDay', schema);

  const flatten = (docs) => docs.flatMap((d) => Array.from({ length: 24 }, (_, hr) => {
    const v = d.h?.[hr] || d.h?.[String(hr)];
    return v ? { at: new Date(dayStart(d.date).getTime() + hr * 36e5), load: v.l || 0, solar: v.s || 0 } : null;
  }).filter(Boolean));

  return {
    /** บันทึกค่าจากมิเตอร์/อินเวอร์เตอร์ (สะสมเข้าชั่วโมงนั้น) */
    async addReading({ houseId, at = new Date(), loadKwh = 0, solarKwh = 0 }) {
      const date = dayKey(at); const hr = hourOf(at);
      await Energy.updateOne({ houseId, date }, {
        $setOnInsert: { day: dayStart(date) },
        $inc: { [`h.${hr}.l`]: loadKwh, [`h.${hr}.s`]: solarKwh, load: loadKwh, solar: solarKwh },
      }, { upsert: true });
      return { houseId, date, hour: hr };
    },
    /** เขียนทั้งวัน (ใช้กับข้อมูลเดโม/นำเข้าย้อนหลัง) */
    async putDays(days) {
      if (!days.length) return;
      await Energy.bulkWrite(days.map((d) => ({
        replaceOne: { filter: { houseId: d.houseId, date: d.date }, upsert: true,
          replacement: { houseId: d.houseId, date: d.date, h: d.h, load: d.load, solar: d.solar, day: dayStart(d.date) } },
      })), { ordered: false });
    },
    async hours(houseId, fromKey, toKey) {
      return flatten(await Energy.find({ houseId, date: { $gte: fromKey, $lte: toKey } }).sort({ date: 1 }).lean());
    },
    async daily(houseId, fromKey, toKey) {
      return (await Energy.find({ houseId, date: { $gte: fromKey, ...(toKey ? { $lte: toKey } : {}) } }, { date: 1, load: 1, solar: 1 }).sort({ date: 1 }).lean())
        .map((d) => ({ date: d.date, load: d.load, solar: d.solar }));
    },
    hasData: async (houseId) => !!(await Energy.exists({ houseId })),
    housesWithData: async () => Energy.distinct('houseId'),
  };
}

// ---------------------------------------------------------------- กล่องแจ้งเตือน + บันทึกการส่ง (ลบอัตโนมัติ 60 วัน)
export function createMongoNotificationRepository() {
  const schema = new mongoose.Schema({
    userId: { type: String, index: true },
    houseId: String,
    eventId: String,
    type: String,
    severity: String,
    title: String,
    body: String,
    deliveries: [{ channel: String, ok: Boolean, error: String, _id: false }],
    readAt: Date,
    at: { type: Date, default: Date.now, expires: 60 * DAY },
  });
  schema.index({ userId: 1, at: -1 });
  const Note = modelOnce('Notification', schema);

  return {
    add: async (doc) => plain((await Note.create(doc)).toObject()),
    addMany: (docs) => Note.insertMany(docs),
    async list(userId, { unread, before, limit = 30 } = {}) {
      const f = { userId };
      if (unread) f.readAt = null;
      if (before) f.at = { $lt: new Date(before) };
      return (await Note.find(f).sort({ at: -1 }).limit(Math.min(limit, 100)).lean()).map(plain);
    },
    unreadCount: (userId) => Note.countDocuments({ userId, readAt: null }),
    async markRead(userId, ids) {
      const f = { userId, readAt: null };
      if (ids?.length) f._id = { $in: ids.map(oid).filter(Boolean) };
      await Note.updateMany(f, { readAt: new Date() });
    },
    /** สำหรับแอดมิน: เฉพาะข้อมูลการส่ง (ไม่รวมหัวข้อ/เนื้อหา เพื่อความเป็นส่วนตัวของลูกบ้าน) */
    async deliveryLog({ channel, ok, page = 1, size = 30 } = {}) {
      const f = { 'deliveries.0': { $exists: true } };
      if (channel || ok !== undefined) f.deliveries = { $elemMatch: { ...(channel ? { channel } : {}), ...(ok !== undefined ? { ok } : {}) } };
      const s = Math.min(Number(size) || 30, 100); const p = Math.max(Number(page) || 1, 1);
      const [total, rows] = await Promise.all([
        Note.countDocuments(f),
        Note.find(f, { userId: 1, type: 1, severity: 1, deliveries: 1, at: 1 }).sort({ at: -1 }).skip((p - 1) * s).limit(s).lean(),
      ]);
      return { items: rows.map(plain), total, page: p, size: s };
    },
    async deliveryStats(since) {
      const rows = await Note.aggregate([
        { $match: { at: { $gte: since } } }, { $unwind: '$deliveries' },
        { $group: { _id: { c: '$deliveries.channel', ok: '$deliveries.ok' }, n: { $sum: 1 } } },
      ]);
      const out = {};
      for (const r of rows) { const c = (out[r._id.c] ||= { sent: 0, failed: 0 }); r._id.ok ? (c.sent += r.n) : (c.failed += r.n); }
      return out;
    },
  };
}
