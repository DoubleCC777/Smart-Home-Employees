import { DEFAULT_RULES, normalizeRules } from '../domain/rules.js';

export function createRuleService({ rules, access, audit }) {
  return {
    async get(user, houseId) {
      await access.requireAccess(user, houseId);
      return (await rules.get(houseId)) ?? { house_id: houseId, ...DEFAULT_RULES };
    },
    async put(user, houseId, body) {
      await access.requireOwnerOrManager(user, houseId);
      const r = await rules.upsert(houseId, normalizeRules(body));
      await audit.log(user.id, 'rules.update', houseId);
      return r;
    },
  };
}
