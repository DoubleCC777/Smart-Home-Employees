// ตรรกะ "คนยืนในโซนนานเกินกำหนด" (ใช้โดย Edge Box) เป็นฟังก์ชันล้วน ทดสอบได้โดยไม่ต้องมีกล้อง
export function createDwellTracker({ dwellMs = 180_000, graceMs = 10_000, cooldownMs = 900_000 } = {}) {
  const tracks = new Map(); // trackId -> { enteredAt, lastInZone, alertedAt }

  return {
    /** detections: [{ trackId, label, bbox }], isInZone(bbox) -> boolean */
    update(now, detections, isInZone) {
      const alerts = [];
      for (const d of detections) {
        if (d.label !== 'person') continue;
        const t = tracks.get(d.trackId) ?? { enteredAt: null, lastInZone: 0, alertedAt: -Infinity };
        if (isInZone(d.bbox)) {
          if (t.enteredAt === null || now - t.lastInZone > graceMs) t.enteredAt = now;
          t.lastInZone = now;
          const dwell = now - t.enteredAt;
          if (dwell >= dwellMs && now - t.alertedAt >= cooldownMs) {
            t.alertedAt = now;
            alerts.push({ trackId: d.trackId, dwellMs: dwell });
          }
        }
        tracks.set(d.trackId, t);
      }
      for (const [id, t] of tracks) if (now - t.lastInZone > 10 * 60_000) tracks.delete(id); // เก็บกวาด
      return alerts;
    },
  };
}
