import { AppError, invalid } from '../domain/errors.js';
import { PURPOSES, REQUIRED, SUMMARY, legalDocuments } from '../domain/pdpa.js';

// ความยินยอมตาม PDPA ของลูกบ้าน
//  - ต้องยอมรับ terms + privacy ฉบับปัจจุบันก่อนเข้าใช้งาน (ตรวจตอนยืนยัน OTP / ใส่ PIN)
//  - location / marketing เลือกได้ และถอนได้ทุกเมื่อ
export const consentRequired = (m = 'กรุณาอ่านและยอมรับเงื่อนไขการใช้งานและประกาศความเป็นส่วนตัวก่อน') => new AppError(428, m);

import { POLICY_VERSION } from './privacyService.js';

/**
 * legacy = ตาราง consents เดิมของระบบ (privacyService: privacy + location ที่ geofence ใช้ตรวจ)
 * เมื่อลูกบ้านยอมรับ/ถอนในเว็บลูกบ้าน จะอัปเดตตารางเดิมให้ตรงกันด้วย เพื่อให้ทั้งระบบเห็นค่าเดียวกัน
 */
export function createConsentService({ consents, settings, audit, config, legacy = null }) {
  const version = config.pdpaVersion;

  async function status(userId) {
    const rows = await consents.current(userId);
    const by = Object.fromEntries(rows.map((r) => [r.purpose, r]));
    const purposes = Object.fromEntries(Object.entries(PURPOSES).map(([k, def]) => {
      const r = by[k];
      return [k, { ...def, granted: !!r?.granted, version: r?.version || null, at: r?.created_at || null, current: r?.version === version }];
    }));
    const missing = REQUIRED.filter((k) => !(purposes[k].granted && purposes[k].current));
    return { version, required: missing.length > 0, missing, purposes };
  }

  /** แปลงค่าที่หน้าเว็บส่งมา { terms: true, privacy: true, location: false, marketing: false } */
  function parse(input) {
    if (!input || typeof input !== 'object') return null;
    const out = {};
    for (const k of Object.keys(PURPOSES)) if (k in input) out[k] = input[k] === true;
    return out;
  }

  return {
    status,
    needs: async (userId) => (await status(userId)).required,

    /** ตรวจก่อนเข้าสู่ระบบ: ถ้ายังไม่ยอมรับฉบับปัจจุบัน ต้องส่งความยินยอมมาด้วย (ไม่นับเป็นการกรอกผิด) */
    async precheck(userId, input) {
      const st = await status(userId);
      if (!st.required) return null;
      const c = parse(input);
      if (!c || REQUIRED.some((k) => c[k] !== true)) throw consentRequired();
      return c;
    },

    /** บันทึกความยินยอม (เพิ่มแถวใหม่เฉพาะรายการที่เปลี่ยน หรือยังไม่เป็นฉบับปัจจุบัน) */
    async apply(userId, input, meta = {}) {
      const c = parse(input);
      if (!c) throw invalid('ข้อมูลความยินยอมไม่ถูกต้อง');
      const st = await status(userId);
      const rows = [];
      for (const [k, granted] of Object.entries(c)) {
        const cur = st.purposes[k];
        if (PURPOSES[k].required && !granted) throw invalid('ถอนการยอมรับข้อกำหนดไม่ได้ในแอป หากไม่ต้องการใช้บริการ กรุณาติดต่อนิติบุคคลเพื่อลบบัญชี');
        if (cur.granted === granted && cur.current) continue;
        rows.push({ purpose: k, version, granted });
      }
      if (rows.length) {
        await consents.record(userId, rows, meta);
        await audit.log(userId, 'resident.consent', userId).catch(() => {});
        if (legacy) {
          for (const r of rows) {
            if (r.purpose === 'privacy' && r.granted) await legacy.setConsent(userId, 'privacy', POLICY_VERSION, true).catch(() => {});
            if (r.purpose === 'location') await legacy.setConsent(userId, 'location', POLICY_VERSION, r.granted).catch(() => {});
          }
        }
      }
      return status(userId);
    },

    history: (userId) => consents.history(userId),

    async legal() {
      const company = await settings.get('company').catch(() => ({}));
      return { version, purposes: PURPOSES, summary: SUMMARY, documents: legalDocuments(company) };
    },
  };
}
