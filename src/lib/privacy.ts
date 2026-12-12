function passesLuhn(digits: string) {
  let sum = 0;
  for (let offset = 0; offset < digits.length; offset++) {
    const digit = Number(digits[digits.length - 1 - offset]);
    const value = digit * (offset % 2 ? 2 : 1);
    sum += value > 9 ? value - 9 : value;
  }
  return sum % 10 === 0;
}

export function redactSensitive(text: string): string {
  return text
    .replace(/[०-९]/gu, (digit) => String(digit.charCodeAt(0) - 0x0966))
    .replace(/\b(?:sk-[\w-]{12,}|gsk_[\w-]{12,}|AIza[\w-]{20,})\b/g, '[redacted credential]')
    .replace(/\bbearer\s+[\w./+=-]{8,}/gi, '[redacted credential]')
    .replace(
      /\b(?:CVV2?|CVC2?|OTP|one[- ]time (?:password|passcode))\s*(?:is\s+|[:=]\s*)?\d{3,8}\b/gi,
      '[redacted code]',
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted email]')
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/gi, '[redacted PAN]')
    .replace(/\b\d(?:[ -]?\d){12,18}\b/g, (candidate) =>
      passesLuhn(candidate.replace(/\D/g, '')) ? '[redacted card]' : candidate,
    )
    .replace(/(?<!\d[ -]?)\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b(?![ -]?\d)/g, '[redacted Aadhaar]')
    .replace(/(?<!\d)(?:(?:\+91|0091)[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)/g, '[redacted phone]')
    .replace(/(?<!\d)\+\d{1,3}[ -]?\d(?:[ -]?\d){8,11}(?!\d)/g, '[redacted phone]');
}
