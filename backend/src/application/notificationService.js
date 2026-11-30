import crypto from 'node:crypto';
import { invalid, notFound } from '../domain/errors.js';
import { EVENT_TYPES, isEventType, render, thaiTime, MODE_LABEL } from '../domain/eventTypes.js';
import { channelsFor } from '../domain/notifyPolicy.js';

const SEVERITIES = ['info', 'warning', 'critical'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * ระบบแจ้งเตือน: ตัดสินช่องทางตามการตั้งค่าของแต่ละคน แล้วส่ง In-app / Web Push / LINE พร้อมบันทึกผลการส่ง
 * - ไม่ทำให้การบันทึกเหตุการณ์ล้มเหลว แม้ช่องทางใดส่งไม่สำเร็จ
 */
export function createNotificationService({ repos, docs, access, settings, line, webPush, audit }) {
  const { memberships, projects, notifPrefs, channels, push, templates, users } = repos;
  const notes = docs.notifications;

  async function templateFor(type) {
    const t = await templates.get(type);
    const m = EVENT_TYPES[type] || EVENT_TYPES.test;
    return { title: t?.title ?? m.title, body: t?.body ?? m.body, severity: t?.severity ?? m.severity, enabled: t?.enabled ?? true };
  }

  async function sendLine(chan, text, { reportMissing = false } = {}) {
    const cfg = await settings.get('line');
    if (!cfg.enabled || !cfg.channelToken) return reportMissing ? { channel: 'line', ok: false, error: 'ผู้ดูแลระบบยังไม่ได้ตั้งค่า LINE OA' } : null;
    if (!chan?.line_user_id && reportMissing) return { channel: 'line', ok: false, error: 'ยังไม่ได้ผูกบัญชี LINE' };
    if (!chan?.line_user_id) return null; // ผู้ใช้ยังไม่ผูก LINE: ข้ามโดยไม่ถือว่าล้มเหลว
    try { await line.push(cfg.channelToken, chan.line_user_id, [{ type: 'text', text: text.slice(0, 4900) }]); return { channel: 'line', ok: true }; }
    catch (e) { return { channel: 'line', ok: false, error: e.message.slice(0, 200) }; }
  }

  async function sendPush(subs, payload) {
    const cfg = await settings.get('push');
    if (!cfg.enabled || !cfg.publicKey || !subs.length) return null;
    let ok = 0; let lastErr = '';
    for (const s of subs) {
      const r = await webPush.send(s, payload, cfg);
      if (r.ok) { ok++; await push.touch(s.endpoint); } else { lastErr = r.error; if (r.gone) await push.remove(s.endpoint); }
    }
    return ok ? { channel: 'push', ok: true } : { channel: 'push', ok: false, error: lastErr };
  }

  /**
   * ส่งแจ้งเตือนเหตุการณ์ถึงสมาชิกบ้าน
   * @param event {_id, houseId, type, at, camera, data, severity}
   * @param opts.excludeUserId ไม่ส่งถึงคนที่ทำให้เกิดเหตุการณ์ (เช่น geofence ของตัวเอง)
   */
  async function dispatch(event, { excludeUserId, onlyUserIds } = {}) {
    try {
      const tpl = await templateFor(event.type);
      if (!tpl.enabled) return { sent: 0 };
      const house = await projects.houseInfo(event.houseId);
      if (!house) return { sent: 0 };
      let members = await memberships.activeMembers(event.houseId);
      if (excludeUserId) members = members.filter((m) => m.user_id !== excludeUserId);
      if (onlyUserIds) members = members.filter((m) => onlyUserIds.includes(m.user_id));
      if (!members.length) return { sent: 0 };

      const at = event.at ? new Date(event.at) : new Date();
      const d = event.data || {};
      const vars = {
        house: `${house.project ? `${house.project} ` : ''}${house.unit_no}`, camera: event.camera || d.camera || 'หน้าบ้าน',
        minutes: d.seconds ? Math.max(1, Math.round(d.seconds / 60)) : d.minutes ?? '', time: thaiTime(at),
        mode: MODE_LABEL[d.mode] || d.mode || '', ...d,
      };
      const title = render(tpl.title, vars); const body = render(tpl.body, vars);
      const base = await settings.publicUrl();
      const url = `/house/${event.houseId}?tab=events`;

      const ids = members.map((m) => m.user_id);
      const prefMap = new Map((await notifPrefs.forHouse(event.houseId)).map((p) => [p.user_id, p]));
      const chanMap = new Map((await channels.byUsers(ids)).map((c) => [c.user_id, c]));
      const subMap = new Map();
      for (const s of await push.byUsers(ids)) subMap.set(s.user_id, [...(subMap.get(s.user_id) || []), s]);

      let sent = 0;
      for (const m of members) {
        const chs = channelsFor({ type: event.type, mode: house.security_mode, prefs: prefMap.get(m.user_id), at });
        if (!chs.length) continue;
        const deliveries = [];
        if (chs.includes('push')) {
          const r = await sendPush(subMap.get(m.user_id) || [], { title, body, url, tag: event.type, severity: tpl.severity, eventId: event._id });
          if (r) deliveries.push(r);
        }
        if (chs.includes('line') && chanMap.get(m.user_id)?.line_enabled !== false) {
          const r = await sendLine(chanMap.get(m.user_id), `${title}\n${body}\n${base}${url}`);
          if (r) deliveries.push(r);
        }
        await notes.add({ userId: m.user_id, houseId: event.houseId, eventId: event._id ? String(event._id) : null, type: event.type,
          severity: tpl.severity, title, body, deliveries, at, readAt: chs.includes('inapp') ? null : new Date() });
        sent++;
      }
      return { sent };
    } catch (e) {
      console.warn('[notify] ส่งแจ้งเตือนไม่สำเร็จ:', e.message);
      return { sent: 0, error: e.message };
    }
  }

  // ------------------------------------------------------------------ ฝั่งผู้ใช้
  const DEFAULT_PREFS = { event_types: [], channels: { inapp: true, push: true, line: true }, quiet_from: null, quiet_to: null, away_only: true };

  return {
    dispatch,
    templateFor,
    /** ส่งข้อความ LINE ถึง LINE userId ที่ระบุ (ใช้โดยระบบแจ้งใบแจ้งหนี้) */
    async sendLineTo(lineUserId, text) {
      const r = await sendLine({ line_user_id: lineUserId }, text, { reportMissing: true });
      return r || { ok: false, error: 'ส่งไม่ได้' };
    },

    async inbox(user, { unread, before, limit } = {}) {
      return { items: await notes.list(user.id, { unread: unread === 'true' || unread === true, before, limit: Number(limit) || 30 }), unread: await notes.unreadCount(user.id) };
    },
    unreadCount: async (user) => ({ unread: await notes.unreadCount(user.id) }),
    async markRead(user, { ids } = {}) { await notes.markRead(user.id, Array.isArray(ids) ? ids : null); return { unread: await notes.unreadCount(user.id) }; },

    /** ช่องทางของผู้ใช้: LINE ที่ผูกไว้ + อุปกรณ์ Push */
    async myChannels(user) {
      const [c, subs, lineCfg, pushCfg] = await Promise.all([channels.get(user.id), push.byUser(user.id), settings.get('line'), settings.get('push')]);
      return {
        line: { available: !!(lineCfg.enabled && lineCfg.channelToken), linked: !!c?.line_user_id, displayName: c?.line_display_name || null, linkedAt: c?.line_linked_at || null, enabled: c?.line_enabled ?? false, basicId: lineCfg.basicId || null },
        push: { available: !!(pushCfg.enabled && pushCfg.publicKey), publicKey: pushCfg.enabled ? pushCfg.publicKey : null, devices: subs },
      };
    },
    async lineLinkCode(user) {
      const cfg = await settings.get('line');
      if (!cfg.enabled || !cfg.channelToken) throw invalid('ผู้ดูแลระบบยังไม่ได้ตั้งค่า LINE Official Account');
      const code = String(crypto.randomInt(100000, 1000000));
      const expires = new Date(Date.now() + 15 * 60e3);
      await channels.setLinkCode(user.id, code, expires);
      const id = cfg.basicId ? cfg.basicId.replace(/^@?/, '@') : null;
      return { code, expiresAt: expires, basicId: id, addFriendUrl: id ? `https://line.me/R/ti/p/${encodeURIComponent(id)}` : null };
    },
    async lineUnlink(user) { await channels.unlinkLine(user.id); await audit.log(user.id, 'line.unlink', user.id); return { ok: true }; },

    async pushSubscribe(user, sub, ua) {
      if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) throw invalid('subscription ไม่ถูกต้อง');
      await push.add(user.id, sub, String(ua || '').slice(0, 200));
      return { ok: true };
    },
    async pushUnsubscribe(user, endpoint) { await push.removeOfUser(user.id, String(endpoint || '')); return { ok: true }; },

    /** ทดสอบส่งถึงตัวเองทุกช่องทาง */
    async test(user) {
      const [c, subs] = await Promise.all([channels.get(user.id), push.byUser(user.id)]);
      const fullSubs = subs.length ? (await push.byUsers([user.id])) : [];
      const time = thaiTime(new Date());
      const deliveries = [];
      const p = await sendPush(fullSubs, { title: 'ทดสอบการแจ้งเตือน', body: `Web Push ใช้งานได้ (${time})`, url: '/inbox', tag: 'test' });
      deliveries.push(p || { channel: 'push', ok: false, error: fullSubs.length ? 'ปิดใช้งาน Web Push' : 'อุปกรณ์นี้ยังไม่ได้เปิดรับแจ้งเตือน' });
      const l = await sendLine(c, `ทดสอบการแจ้งเตือน\nLINE ใช้งานได้ (${time})`, { reportMissing: true });
      if (l) deliveries.push(l);
      await notes.add({ userId: user.id, type: 'test', severity: 'info', title: 'ทดสอบการแจ้งเตือน', body: `ส่งทดสอบเมื่อ ${time}`, deliveries, at: new Date() });
      return { deliveries };
    },

    async prefs(user, houseId) {
      await access.requireMember(user, houseId);
      const p = await notifPrefs.get(user.id, houseId);
      return { ...DEFAULT_PREFS, ...(p || {}), types: Object.entries(EVENT_TYPES).filter(([k]) => k !== 'test').map(([k, v]) => ({ type: k, label: v.label, category: v.category, severity: v.severity, awayOnly: v.awayOnly })) };
    },
    async setPrefs(user, houseId, b = {}) {
      await access.requireMember(user, houseId);
      const off = (Array.isArray(b.event_types) ? b.event_types : []).filter(isEventType);
      const ch = b.channels || {};
      const qf = b.quiet_from || null; const qt = b.quiet_to || null;
      if ((qf && !TIME_RE.test(qf)) || (qt && !TIME_RE.test(qt))) throw invalid('รูปแบบเวลา HH:MM');
      const saved = await notifPrefs.upsert(user.id, houseId, {
        event_types: off, channels: { inapp: ch.inapp !== false, push: !!ch.push, line: !!ch.line },
        quiet_from: qf && qt ? qf : null, quiet_to: qf && qt ? qt : null, away_only: b.away_only !== false,
      });
      return saved;
    },

    // ------------------------------------------------------------------ LINE webhook
    async lineWebhook(rawBody, signature, payload) {
      const cfg = await settings.get('line');
      if (!line.verifySignature(cfg.channelSecret, rawBody, signature)) throw Object.assign(new Error('bad signature'), { status: 401 });
      for (const ev of payload?.events || []) {
        const lineUserId = ev.source?.userId;
        if (!lineUserId) continue;
        const reply = (text) => ev.replyToken && line.reply(cfg.channelToken, ev.replyToken, [{ type: 'text', text }]).catch(() => {});
        if (ev.type === 'follow') await reply('สวัสดีครับ 🙏 ส่งรหัส 6 หลักจากเมนู "ตั้งค่าแจ้งเตือน" ในแอป Smart Home เพื่อเชื่อมบัญชีและรับแจ้งเตือน');
        if (ev.type === 'message' && ev.message?.type === 'text') {
          const code = (ev.message.text.match(/\b\d{6}\b/) || [])[0];
          if (!code) { await reply('ส่งรหัส 6 หลักจากแอปเพื่อเชื่อมบัญชีครับ'); continue; }
          const c = await channels.findByLinkCode(code);
          if (!c) { await reply('รหัสไม่ถูกต้องหรือหมดอายุ ขอรหัสใหม่ในแอปได้เลยครับ'); continue; }
          let name = null;
          try { name = (await line.profile(cfg.channelToken, lineUserId)).displayName; } catch { /* ไม่บังคับ */ }
          await channels.linkLine(c.user_id, lineUserId, name);
          await audit.log(c.user_id, 'line.link', c.user_id);
          const u = await users.findById(c.user_id);
          await reply(`เชื่อมบัญชีสำเร็จ ✅ ${u?.name || ''}\nต่อไปนี้จะได้รับแจ้งเตือนจากบ้านของคุณทาง LINE`);
        }
      }
      return { ok: true };
    },

    // ------------------------------------------------------------------ ฝั่งแอดมิน
    async adminTemplates(user) {
      access.requireAdmin(user);
      const saved = new Map((await templates.list()).map((t) => [t.event_type, t]));
      return Object.entries(EVENT_TYPES).map(([k, v]) => ({ event_type: k, label: v.label, category: v.category, ...v, ...(saved.get(k) || {}), default: { title: v.title, body: v.body } }));
    },
    async adminSaveTemplate(user, type, b = {}) {
      access.requireAdmin(user);
      if (!isEventType(type)) throw notFound('unknown event type');
      if (!String(b.title || '').trim() || !String(b.body || '').trim()) throw invalid('ต้องมีหัวข้อและข้อความ');
      if (!SEVERITIES.includes(b.severity)) throw invalid('bad severity');
      const t = await templates.upsert({ event_type: type, title: b.title.trim().slice(0, 200), body: b.body.trim().slice(0, 1000), severity: b.severity, enabled: b.enabled !== false });
      await audit.log(user.id, 'template.update', type);
      return t;
    },
    async adminDeliveryLog(user, query = {}) {
      access.requireAdmin(user);
      const ok = query.ok === 'true' ? true : query.ok === 'false' ? false : undefined;
      const res = await notes.deliveryLog({ channel: query.channel || undefined, ok, page: query.page, size: query.size });
      const emails = new Map();
      for (const id of new Set(res.items.map((r) => r.userId))) emails.set(id, (await users.findById(id))?.email || '-');
      return { ...res, items: res.items.map((r) => ({ ...r, user: emails.get(r.userId), label: EVENT_TYPES[r.type]?.label || r.type })) };
    },
    async adminStats(user) {
      access.requireAdmin(user);
      return { last7d: await notes.deliveryStats(new Date(Date.now() - 7 * 864e5)), ...(await channels.stats()) };
    },
    async adminCheckLine(user) {
      access.requireAdmin(user);
      const cfg = await settings.get('line');
      if (!cfg.channelToken) throw invalid('ยังไม่ได้ใส่ Channel access token');
      try { const info = await line.botInfo(cfg.channelToken); return { ok: true, displayName: info.displayName, basicId: info.basicId }; }
      catch (e) { return { ok: false, error: e.message }; }
    },
    seedTemplates: async () => { for (const [k, v] of Object.entries(EVENT_TYPES)) await templates.seedIfMissing({ event_type: k, title: v.title, body: v.body, severity: v.severity }); },
  };
}
