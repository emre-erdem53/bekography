/**
 * Telefon biçimi:
 * - Türkiye cep numarası 10 hane olarak saklanır: "5XXXXXXXXX"
 * - Yurt dışı numara ülke koduyla saklanır: "+4915123456789" (E.164)
 */

/** Yazılan/yapıştırılan metni saklama biçimine yaklaştırır; yarım girişleri korur. */
export function sanitizePhoneInput(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, "");
  const isInternational = cleaned.startsWith("+") || cleaned.startsWith("00");
  let digits = cleaned.replace(/\D/g, "");

  if (isInternational) {
    if (!cleaned.startsWith("+")) digits = digits.slice(2);
    // +90 5XX… → Türkiye cep numarası
    const turkish = /^900?(5\d*)$/.exec(digits);
    if (turkish) return turkish[1].slice(0, 10);
    return `+${digits.slice(0, 15)}`;
  }

  // 905XX… (artı işareti olmadan yapıştırılmış)
  if (/^905\d{9}/.test(digits)) digits = digits.slice(2);

  const turkish = /^0?(5\d*)$/.exec(digits);
  if (turkish) return turkish[1].slice(0, 10);

  // Ülke kodu belirsiz: silmeden bırak, kullanıcıya + ile yazması söylenir.
  return digits.slice(0, 15);
}

export function isValidPhone(value: string): boolean {
  const phone = sanitizePhoneInput(value);
  if (/^5\d{9}$/.test(phone)) return true;
  if (phone.startsWith("+90")) return /^\+90[1-9]\d{9}$/.test(phone);
  return /^\+[1-9]\d{7,14}$/.test(phone);
}

const TWO_DIGIT_COUNTRY_CODES =
  /^(20|27|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])/;

function countryCodeLength(digits: string): number {
  if (/^[17]/.test(digits)) return 1;
  return TWO_DIGIT_COUNTRY_CODES.test(digits) ? 2 : 3;
}

function formatInternational(phone: string): string {
  const digits = phone.slice(1);
  const codeLength = countryCodeLength(digits);
  const code = digits.slice(0, codeLength);
  const rest = digits.slice(codeLength);
  const groups = rest.match(/\d{1,3}/g) ?? [];
  // Sonda tek hane kalmasın: "555 012 3" → "555 0123"
  if (groups.length > 1 && groups[groups.length - 1].length === 1) {
    const last = groups.pop();
    groups[groups.length - 1] += last;
  }
  return [`+${code}`, ...groups].join(" ");
}

/** Giriş alanı: "5XX XXX XX XX" veya "+49 151 234 567 89" */
export function formatPhoneInput(value: string): string {
  const phone = sanitizePhoneInput(value);
  if (phone.startsWith("+")) return formatInternational(phone);
  if (!phone.startsWith("5")) return phone;
  return [
    phone.slice(0, 3),
    phone.slice(3, 6),
    phone.slice(6, 8),
    phone.slice(8),
  ]
    .filter(Boolean)
    .join(" ");
}

/** Gösterim: "05XX XXX XX XX" veya "+49 151 234 567 89" */
export function formatPhoneDisplay(value: string): string {
  if (!isValidPhone(value)) return value.trim() || "—";
  const formatted = formatPhoneInput(value);
  return formatted.startsWith("+") ? formatted : `0${formatted}`;
}
