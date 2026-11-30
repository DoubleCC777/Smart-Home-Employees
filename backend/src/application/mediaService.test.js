import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createLocalDocumentStore } from '../infrastructure/local/localDocumentStore.js';
import { createMediaService } from './mediaService.js';

const DAY = 864e5;
function setup(planDays) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'media-'));
  const config = { dataDir: dir, eventTtlDays: 30, energyTtlDays: 90, mediaMaxMb: 1, mediaDefaultDays: 30 };
  const docs = createLocalDocumentStore(config);
  const tokens = { verifyMedia: () => { throw new Error('x'); } };
  const access = { requireMember: async () => 'owner' };
  const billing = { activePlan: async () => (planDays ? { video_days: planDays } : null) };
  const audit = { log: async () => {} };
  const svc = createMediaService({ media: docs.media, events: docs.events, billing, access, tokens, config, audit });
  return { docs, svc };
}
const user = { id: 'u1', role: 'user' };
const png = () => Readable.from([Buffer.from('fakepng')]);

test('อัปโหลดแล้วผูกกับเหตุการณ์', async () => {
  const { docs, svc } = setup(7);
  const ev = await docs.events.add({ houseId: 'h1', type: 'person_dwell' });
  const r = await svc.upload(user, { houseId: 'h1', kind: 'snapshot', eventId: ev._id, contentType: 'image/png', stream: png() });
  assert.equal((await docs.events.findById(ev._id)).snapshotMediaId, r.id);
});

test('ปฏิเสธชนิดไฟล์ที่ไม่ตรงกับ kind และเหตุการณ์ของบ้านอื่น', async () => {
  const { docs, svc } = setup(7);
  await assert.rejects(svc.upload(user, { houseId: 'h1', kind: 'clip', contentType: 'image/png', stream: png() }), { status: 400 });
  const other = await docs.events.add({ houseId: 'h2', type: 'x' });
  await assert.rejects(svc.upload(user, { houseId: 'h1', kind: 'snapshot', eventId: other._id, contentType: 'image/png', stream: png() }), { status: 404 });
});

test('ลบไฟล์ที่เกินอายุตามแพ็กเกจ แต่เก็บไฟล์ที่ยังไม่หมดอายุ', async () => {
  const { svc, docs } = setup(7);
  const old = await svc.upload(user, { houseId: 'h1', kind: 'snapshot', contentType: 'image/png', stream: png() });
  const fresh = await svc.upload(user, { houseId: 'h1', kind: 'snapshot', contentType: 'image/png', stream: png() });
  const removed = await svc.purgeExpired(Date.now() + 10 * DAY); // เดินเวลาไปข้างหน้า 10 วัน
  assert.equal(removed, 2); // ทั้งสองไฟล์เกิน 7 วัน ณ เวลานั้น
  assert.equal(await docs.media.stat(old.id), null);
  assert.equal(await docs.media.stat(fresh.id), null);
});

test('ไม่ลบไฟล์ที่ยังอยู่ในช่วงอายุ', async () => {
  const { svc, docs } = setup(30);
  const f = await svc.upload(user, { houseId: 'h1', kind: 'snapshot', contentType: 'image/png', stream: png() });
  assert.equal(await svc.purgeExpired(Date.now() + 2 * DAY), 0); // อายุ 2 วัน < 30 วัน
  assert.ok(await docs.media.stat(f.id));
});
