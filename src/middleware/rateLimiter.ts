import { Request, Response, NextFunction } from 'express';

// Menyimpan data kegagalan login di memori
// Key: IP Address, Value: { count: jumlah salah, lockUntil: waktu dikunci (timestamp) }
const failedAttemptsStore = new Map<string, { count: number; lockUntil: number }>();

export const loginLimiter = (req: Request, res: Response, next: NextFunction) => {
  const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
  const ipStr = Array.isArray(ip) ? ip[0] : String(ip);

  const record = failedAttemptsStore.get(ipStr);
  const now = Date.now();

  // 1. Cek apakah IP sedang ditangguhkan
  if (record && record.lockUntil > now) {
    const timeLeftMs = record.lockUntil - now;
    const minutesLeft = Math.floor(timeLeftMs / 60000);
    const secondsLeft = Math.ceil((timeLeftMs % 60000) / 1000);

    let timeMessage = '';
    if (minutesLeft > 0) {
      timeMessage = `${minutesLeft} menit ${secondsLeft} detik`;
    } else {
      timeMessage = `${secondsLeft} detik`;
    }

    console.warn(`[RateLimit] IP ${ipStr} mencoba login tetapi sedang diblokir. Sisa waktu: ${timeMessage}`);

    return res.status(429).json({
      message: `Anda telah salah login sebanyak 5 kali. Coba lagi dalam ${timeMessage} demi keamanan akun Anda.`
    });
  }

  // 2. Intersepsi fungsi res.json untuk mendeteksi kesuksesan/kegagalan setelah controller selesai
  const originalJson = res.json;
  res.json = function (body: any) {
    const statusCode = res.statusCode;
    const currentRecord = failedAttemptsStore.get(ipStr) || { count: 0, lockUntil: 0 };

    if (statusCode >= 400) {
      // Login gagal
      if (currentRecord.lockUntil > 0 && currentRecord.lockUntil < now) {
        // Jika masa blokir sebelumnya sudah lewat, reset hitungan ke 0 terlebih dahulu
        currentRecord.count = 0;
        currentRecord.lockUntil = 0;
      }

      currentRecord.count += 1;
      console.log(`[RateLimit] Percobaan login GAGAL dari IP ${ipStr} (${currentRecord.count}/5)`);

      if (currentRecord.count >= 5) {
        currentRecord.lockUntil = now + 5 * 60 * 1000; // Tangguhkan selama 5 menit
        console.warn(`[RateLimit] 🚨 IP ${ipStr} telah salah login sebanyak 5 kali! DIBLOKIR SELAMA 5 MENIT.`);
      }

      failedAttemptsStore.set(ipStr, currentRecord);
    } else {
      // Login sukses -> Reset riwayat kesalahan untuk IP ini
      if (currentRecord.count > 0) {
        console.log(`[RateLimit] Login BERHASIL dari IP ${ipStr}. Menghapus riwayat kesalahan.`);
        failedAttemptsStore.delete(ipStr);
      }
    }

    return originalJson.call(this, body);
  };

  next();
};

