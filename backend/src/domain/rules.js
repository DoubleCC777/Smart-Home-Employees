// กฎตรวจจับคนยืนหน้าบ้าน (ค่าเริ่มต้น: 3 นาที)
export const DEFAULT_RULES = Object.freeze({
  enabled: true, dwell_seconds: 180, cooldown_minutes: 15, active_from: '00:00', active_to: '23:59',
});

const clamp = (v, lo, hi, d) => Math.min(Math.max(Number(v) || d, lo), hi);

export function normalizeRules(input = {}) {
  return {
    enabled: !!input.enabled,
    dwell_seconds: clamp(input.dwell_seconds, 30, 3600, DEFAULT_RULES.dwell_seconds),
    cooldown_minutes: clamp(input.cooldown_minutes, 1, 240, DEFAULT_RULES.cooldown_minutes),
    active_from: input.active_from || DEFAULT_RULES.active_from,
    active_to: input.active_to || DEFAULT_RULES.active_to,
  };
}
