import { defineStore } from 'pinia';
import { authService } from '@/services/auth.service';
import { setUnauthorizedHandler, tokenStore } from '@/services/api';
import type { ConsentChoice, ConsentStatus, Session, User } from '@/types';
import { consentService } from '@/services/consent.service';
import { realtime } from '@/services/realtime';

const USER_KEY = 'rh_user';
const PHONE_KEY = 'rh_phone';
const LOCK_AFTER_MS = 5 * 60e3; // ซ่อนแอปเกิน 5 นาที → ต้องใส่ PIN ใหม่

function readUser(): User | null {
  try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: tokenStore.get(),
    user: readUser(),
    phone: localStorage.getItem(PHONE_KEY) || '',
    // เปิดแอปมาใหม่ทุกครั้งต้องปลดล็อกด้วย PIN
    locked: !!tokenStore.get(),
    hiddenAt: 0,
    consent: null as ConsentStatus | null,
  }),
  getters: {
    loggedIn: (s) => !!s.token && !!s.user,
    consentRequired: (s) => !!s.consent?.required,
    firstName: (s) => (s.user?.name || '').replace(/^(คุณ|นาย|นางสาว|นาง)\s*/, '').split(/\s+/)[0] || 'ลูกบ้าน',
  },
  actions: {
    init() {
      setUnauthorizedHandler(() => this.logout());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.hiddenAt = Date.now();
        else if (this.loggedIn && this.hiddenAt && Date.now() - this.hiddenAt > LOCK_AFTER_MS) this.locked = true;
      });
    },
    rememberPhone(phone: string) {
      this.phone = phone.replace(/\D/g, '');
      localStorage.setItem(PHONE_KEY, this.phone);
    },
    applySession(s: Session) {
      this.token = s.token;
      this.user = s.user;
      this.locked = false;
      this.consent = null;
      tokenStore.set(s.token);
      localStorage.setItem(USER_KEY, JSON.stringify(s.user));
    },
    start: (phone: string) => authService.start(phone),
    requestOtp: (phone: string, purpose: 'login' | 'reset' = 'login') => authService.requestOtp(phone, purpose),
    verifyOtp: (phone: string, code: string, consents?: ConsentChoice) => authService.verifyOtp(phone, code, consents),
    requestActivation: (phone: string, purpose: 'activate' | 'reset', consents?: ConsentChoice) => authService.requestActivation(phone, purpose, consents),
    register: (b: Parameters<typeof authService.register>[0]) => authService.register(b),
    activationStatus: (id: string, secret: string) => authService.activationStatus(id, secret),
    cancelActivation: (id: string, secret: string) => authService.cancelActivation(id, secret),
    async completeActivation(id: string, secret: string, pin: string) {
      this.applySession(await authService.completeActivation(id, secret, pin));
    },
    async setupPin(setupToken: string, pin: string) {
      this.applySession(await authService.setupPin(setupToken, pin));
    },
    async loginPin(phone: string, pin: string, consents?: ConsentChoice) {
      this.applySession(await authService.loginPin(phone, pin, consents));
      this.rememberPhone(phone);
    },
    async unlock(pin: string) {
      await authService.unlock(pin);
      this.locked = false;
    },
    async refreshMe() {
      const r = await authService.me();
      this.user = r.user;
      localStorage.setItem(USER_KEY, JSON.stringify(r.user));
      return r;
    },
    /** สถานะความยินยอม PDPA ของผู้ใช้ที่ล็อกอินอยู่ (ถ้าเงื่อนไขเปลี่ยนเวอร์ชัน ต้องยอมรับใหม่) */
    async loadConsent() {
      this.consent = await consentService.status();
      return this.consent;
    },
    async updateConsent(c: ConsentChoice) {
      this.consent = await consentService.update(c);
      return this.consent;
    },
    logout() {
      this.consent = null;
      realtime.disconnect();
      this.token = null;
      this.user = null;
      this.locked = false;
      tokenStore.set(null);
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem('rh_house');
    },
  },
});
