/**
 * A WhatsApp number as wa.me wants it: country code first, digits only. Null
 * when it can't be one. A number typed the way it is dialled at home (077…)
 * has no country in it, so it is refused, never guessed.
 */
export function whatsAppDigits(typed: string): string | null {
  const digits = typed.replace(/[^\d]/g, "").replace(/^00/, "");
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

export const WHATSAPP_HELP = "Start with the country code, without the first 0. Sri Lanka: +94 77 123 4567. Thailand: +66 81 234 5678.";
