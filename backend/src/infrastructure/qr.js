import QRCode from 'qrcode';

export const createQrEncoder = () => ({ toDataUrl: (text) => QRCode.toDataURL(text) });
