import { registerAuthRoutes } from './auth.js';
import { registerHouseRoutes } from './houses.js';
import { registerOperationRoutes } from './operations.js';
import { registerEventRoutes } from './events.js';
import { registerExportRoutes } from './export.js';
import { registerAdminRoutes } from './admin.js';
import { registerResidentRoutes } from './resident.js';

export function registerRoutes(app, ctx) {
  registerAuthRoutes(app, ctx);
  registerHouseRoutes(app, ctx);
  registerOperationRoutes(app, ctx);
  registerEventRoutes(app, ctx);
  registerExportRoutes(app, ctx);
  registerAdminRoutes(app, ctx);
  registerResidentRoutes(app, ctx);
}
