import { invalid } from '../../../domain/errors.js';

export function registerExportRoutes(app, { services, config }) {
  const { export: exportService } = services;
  const auth = { preHandler: app.authenticate };

  // GET /api/houses/:id/events/export?from=YYYY-MM-DD&to=YYYY-MM-DD  -> CSV
  app.get('/houses/:id/events/export', auth, async (req, reply) => {
    const { from, to } = req.query;
    const houseId = req.params.id;
    if (!houseId) throw invalid('ระบุ houseId');
    const result = await exportService.events(req.user, houseId, { from, to });
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${result.filename}"`)
      .send(result.content);
  });

  // GET /api/export/energy?houseId=...&from=YYYY-MM-DD&to=YYYY-MM-DD  -> CSV
  app.get('/export/energy', auth, async (req, reply) => {
    const { houseId, from, to } = req.query;
    if (!houseId) throw invalid('ระบุ houseId');
    const result = await exportService.energy(req.user, houseId, { from, to });
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${result.filename}"`)
      .send(result.content);
  });

  // GET /api/export/invoices?period=YYYY-MM&houseId=...  -> CSV (แอดมิน/นิติบุคคล)
  app.get('/export/invoices', auth, async (req, reply) => {
    const { period, houseId } = req.query;
    if (!period) throw invalid('ระบุ period เช่น 2026-01');
    const result = await exportService.invoices(req.user, { period, houseId });
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="${result.filename}"`)
      .send(result.content);
  });
}