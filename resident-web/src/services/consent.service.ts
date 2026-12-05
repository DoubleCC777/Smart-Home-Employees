import { http, USE_MOCK } from './api';
import { mockConsent } from './mock/mockApi';
import type { ConsentChoice, ConsentStatus, Legal } from '@/types';

/** PDPA: เนื้อหาเงื่อนไข · สถานะความยินยอม · ยอมรับ/ถอน */
const real = {
  legal: async () => (await http.get<Legal>('/resident/legal')).data,
  status: async () => (await http.get<ConsentStatus>('/resident/consents')).data,
  update: async (c: ConsentChoice) => (await http.put<ConsentStatus>('/resident/consents', c)).data,
};

export const consentService: typeof real = USE_MOCK ? mockConsent : real;
