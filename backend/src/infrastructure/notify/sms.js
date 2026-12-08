// ส่ง SMS สำหรับรหัส OTP
// SMS_PROVIDER=console (ค่าเริ่มต้น) → พิมพ์รหัสลงหน้าต่างเซิร์ฟเวอร์เท่านั้น ใช้ตอนพัฒนา
// SMS_PROVIDER=thaibulksms → ส่งจริงผ่าน ThaiBulkSMS (ต้องตั้ง SMS_API_KEY, SMS_API_SECRET, SMS_SENDER)
export function createSmsClient(config) {
  const provider = config.smsProvider;

  async function sendThaiBulk(phone, message) {
    const auth = Buffer.from(`${config.smsApiKey}:${config.smsApiSecret}`).toString('base64');
    const body = new URLSearchParams({ msisdn: phone, message, sender: config.smsSender || 'SMARTHOME' });
    const res = await fetch('https://api-v2.thaibulksms.com/sms', {
      method: 'POST',
      headers: { authorization: `Basic ${auth}`, 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) throw new Error(`SMS provider ${res.status}`);
  }

  return {
    /** true = ส่งถึงมือถือจริง, false = แค่พิมพ์ในหน้าต่างเซิร์ฟเวอร์ */
    get live() { return provider === 'thaibulksms'; },
    async send(phone, message) {
      if (provider === 'thaibulksms') return sendThaiBulk(phone, message);
      console.log(`[sms:console] ถึง ${phone}: ${message}`);
    },
  };
}
