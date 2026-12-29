export function isValidPalestinianPhone(phone: string): boolean {
  const digits = phone.replace(/[^\d]/g, '');
  if (/^05[69]\d{7}$/.test(digits)) return true;
  if (/^9705[69]\d{7}$/.test(digits)) return true;
  if (/^9725[69]\d{7}$/.test(digits)) return true;
  return false;
}

export async function compressImageToDataUrl(
  file: File,
  maxWidth = 640,
  quality = 0.68,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('الملف المحدد ليس صورة صالحة.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر ضغط الصورة.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const result = canvas.toDataURL('image/jpeg', quality);
        resolve(result);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
