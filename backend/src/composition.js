// Composition root: ที่เดียวที่ประกอบชั้นต่างๆ เข้าด้วยกัน (เปลี่ยนฐานข้อมูล/ผู้ให้บริการได้โดยแก้ที่นี่)
import { openPostgres } from './infrastructure/postgres/client.js';
import { createPostgresRepositories } from './infrastructure/postgres/repositories.js';
import { openDocumentStore } from './infrastructure/mongo/connection.js';
import { createPasswordHasher } from './infrastructure/security/passwordHasher.js';
import { createTokenService } from './infrastructure/security/tokenService.js';
import { createQrEncoder } from './infrastructure/qr.js';
import { createLineClient } from './infrastructure/notify/lineMessaging.js';
import { createWebPushClient } from './infrastructure/notify/webPush.js';
import { createAccessService } from './application/accessService.js';
import { createAuthService } from './application/authService.js';
import { createHouseService } from './application/houseService.js';
import { createInvitationService } from './application/invitationService.js';
import { createDeviceService } from './application/deviceService.js';
import { createRuleService } from './application/ruleService.js';
import { createBillingService } from './application/billingService.js';
import { createEnergyService } from './application/energyService.js';
import { createEventService } from './application/eventService.js';
import { createExportService } from './application/exportService.js';
import { createMediaService } from './application/mediaService.js';
import { createAdminService } from './application/adminService.js';
import { createNotificationService } from './application/notificationService.js';
import { createSettingsService } from './application/settingsService.js';
import { createGeofenceService } from './application/geofenceService.js';
import { createJobs } from './application/jobs.js';
import { createOpsRepositories } from './infrastructure/postgres/opsRepositories.js';
import { createMailer } from './infrastructure/notify/mailer.js';
import { createMongoBackup } from './infrastructure/mongo/backup.js';
import { createEmailService } from './application/emailService.js';
import { createReportService } from './application/reportService.js';
import { createInvoiceNotifyService } from './application/invoiceNotifyService.js';
import { createBackupService } from './application/backupService.js';
import { createPrivacyService } from './application/privacyService.js';
import { createResidentRepositories } from './infrastructure/postgres/residentRepositories.js';
import { createSmsClient } from './infrastructure/notify/sms.js';
import { createResidentAuthService } from './application/residentAuthService.js';
import { createResidentService } from './application/residentService.js';
import { createConsentService } from './application/consentService.js';
import { createResidentControlService } from './application/residentControlService.js';
import { createResidentHouseholdService } from './application/residentHouseholdService.js';
import { createResidentLayoutService } from './application/residentLayoutService.js';
import { createIntegrationService } from './application/integrationService.js';
import { createSecretBox } from './infrastructure/security/secretBox.js';
import { createSafeNet } from './infrastructure/net/safeNet.js';
import { createRealtimeBus } from './interfaces/realtime/bus.js';
import { seedInitialData } from './application/seed.js';

export async function compose(config) {
  const pg = await openPostgres(config);          // ข้อมูลถาวร
  const repos = createPostgresRepositories(pg);
  const docs = await openDocumentStore(config);   // เหตุการณ์ พลังงาน กล่องแจ้งเตือน รูป วิดีโอ (MongoDB)
  const hasher = createPasswordHasher();
  const tokens = createTokenService(config);
  const qr = createQrEncoder();
  const line = createLineClient();
  const webPush = createWebPushClient();
  const access = createAccessService(repos);
  const { users, projects, audit, billing, devices, rules, memberships, invitations, settings: settingsRepo, geofences, presence } = repos;

  const settings = createSettingsService({ settings: settingsRepo, access, audit, webPush, config });
  const notifications = createNotificationService({ repos, docs, access, settings, line, webPush, audit });
  const media = createMediaService({ media: docs.media, events: docs.events, billing, access, tokens, config, audit });
  const events = createEventService({ events: docs.events, devices, media, access, tokens, notifications, config });
  const energy = createEnergyService({ energy: docs.energy, events: docs.events, projects, access, settings, notifications });
  const auth = createAuthService({ users, hasher, tokens, audit });

  const ops = createOpsRepositories(pg);
  const email = createEmailService({ mailer: createMailer(), settings, access, audit });
  const privacy = createPrivacyService({ ops, users, hasher, access, audit, settings, billing, config });
  const exportService = createExportService({ events: docs.events, energy: docs.energy, billing: repos.billing, access, config });

  const services = {
    auth, settings, notifications, media, events, energy, export: exportService, email, privacy,
    reports: createReportService({ ops, email, settings, access, audit }),
    invoiceNotify: createInvoiceNotifyService({ ops, email, notifications, docs, settings }),
    backup: createBackupService({ ops, mongoBackup: docs.kind === 'mongodb' ? createMongoBackup() : null, config, access, audit }),
    houses: createHouseService({ repos, docs, access, audit, events, energy, billing }),
    invitations: createInvitationService({ invitations, memberships, projects, access, tokens, qr, audit, billing: repos.billing }),
    devices: createDeviceService({ devices, billing, access, audit, events, commands: ops.commands, settings, users, notify: (h, p) => realtime.houseDevice(h, p) }),
    rules: createRuleService({ rules, access, audit }),
    billing: createBillingService({ billing, projects, access, audit, settings, qr }),
    geofence: createGeofenceService({ geofences, presence, projects, users, access, events, audit, hasLocationConsent: (id) => privacy.hasLocationConsent(id) }),
    admin: createAdminService({ repos, docs, access, hasher, auth, notifications }),
  };
  // ---- เว็บลูกบ้าน (/resident/): ล็อกอินเบอร์โทร + PIN · คำขอเปิดใช้งานให้นิติบุคคลอนุมัติ · PDPA · บ้าน 3D
  const residentRepos = createResidentRepositories(pg);
  services.consent = createConsentService({ consents: residentRepos.consents, settings, audit, config, legacy: ops.privacy });
  services.residentAuth = createResidentAuthService({ ...residentRepos, consent: services.consent, access, hasher, tokens, sms: createSmsClient(config), audit, config });
  services.resident = createResidentService({ ...residentRepos, projects, devices, access, config, houses: services.houses, events: services.events, notifications: services.notifications });
  // เรียลไทม์ (Socket.IO): อุปกรณ์ ผลคำสั่ง เหตุการณ์ใหม่ โหมดบ้าน
  const realtime = createRealtimeBus();
  services.residentControl = createResidentControlService({ ...residentRepos, access, audit, users, projects, events, bus: realtime, residentPresent: services.resident.presentDevice });
  services.household = createResidentHouseholdService({ household: residentRepos.household, memberships, billing, access, hasher, audit });
  services.access = access;
  services.layout = createResidentLayoutService({ ...residentRepos, access, audit, bus: realtime, ensureHouse: services.resident.ensureHouse });
  services.resident.attachLayout(services.layout);
  // ตัวเชื่อมอุปกรณ์สมาร์ทโฮมทุกชนิด (Home Assistant · MQTT/Zigbee2MQTT · Webhook · ฮับในบ้าน)
  services.integrations = createIntegrationService({ ...residentRepos, access, audit, secretBox: createSecretBox(config), net: createSafeNet({ allowPrivate: config.integrationsAllowPrivate }), control: services.residentControl, config, houses: projects });
  services.residentControl.setDispatcher((d, patch, id) => services.integrations.dispatch(d, patch, id));
  // ทุกเหตุการณ์ที่บันทึก (กล้อง geofence ระบบ) ส่งต่อให้เว็บลูกบ้านที่เปิดอยู่ทันที
  const dispatch = notifications.dispatch.bind(notifications);
  notifications.dispatch = async (ev, opts) => {
    try { realtime.toHouse(String(ev.houseId || ev.house_id), 'event', events.present(ev)); } catch { /* ไม่ให้กระทบการแจ้งเตือน */ }
    if (ev.type === 'mode_changed') realtime.toHouse(String(ev.houseId || ev.house_id), 'mode', { mode: ev.data?.mode });
    return dispatch(ev, opts);
  };

  await seedInitialData({ repos, docs, hasher, config, settings, notifications, media, demoDir: events.DEMO_DIR });
  const jobs = createJobs({ services, repos, docs, settings, config });

  return {
    services, tokens, jobs, ops, realtime, access,
    meta: { postgres: pg.kind, events: docs.kind, media: docs.kind === 'mongodb' ? 'mongodb-gridfs' : 'local-files' },
    shutdown: async () => { jobs.stop(); await services.integrations?.stopAll().catch(() => {}); await docs.close?.(); await pg.end(); },
  };
}
