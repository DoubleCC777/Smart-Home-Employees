// ทะเบียนตัวเชื่อม — เพิ่มยี่ห้อ/โปรโตคอลใหม่ได้โดยสร้างไฟล์ในโฟลเดอร์นี้แล้วเพิ่มในรายการ
// แต่ละตัวมี: kind, label, icon, desc, help, fields[], discover?, manual?, persistent?, test(), discover(), send(), connect()
import homeassistant from './homeassistant.js';
import mqtt from './mqtt.js';
import webhook from './webhook.js';
import hub from './hub.js';
import tuya from './tuya.js';

export const CONNECTORS = { tuya, homeassistant, mqtt, webhook, hub };
export const connectorOf = (kind) => CONNECTORS[kind] || null;
export const connectorCatalog = () => Object.values(CONNECTORS).map((c) => ({
  kind: c.kind, label: c.label, icon: c.icon, desc: c.desc, help: c.help,
  fields: c.fields, discover: !!c.discover, manual: !!c.manual, generated: !!c.generatedSecret,
}));
