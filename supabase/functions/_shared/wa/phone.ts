/**
 * Formas plausíveis de um número para casar com profiles.whatsapp.
 *
 * A Meta pode entregar celulares brasileiros sem o nono dígito inserido. A posição
 * desse dígito depende da presença do DDI 55, então a decisão precisa considerar o
 * comprimento e o prefixo, não apenas o valor do primeiro dígito do assinante.
 */
export function candidatesFor(from: string): string[] {
  const digits = from.replace(/\D/g, '');
  const forms = new Set<string>();
  if (!digits) return [];

  forms.add(digits);

  const subscriberOffset = digits.startsWith('55') ? 4 : 2;
  const localLength = digits.length - subscriberOffset;
  const firstSubscriberDigit = digits[subscriberOffset];

  // Celular antigo de 8 dígitos. Prefixos móveis brasileiros começam entre 6 e 9.
  if (localLength === 8 && /^[6-9]$/.test(firstSubscriberDigit)) {
    forms.add(digits.slice(0, subscriberOffset) + '9' + digits.slice(subscriberOffset));
  }

  // E.164 atual de celular. Mantém também a forma que a Meta pode entregar sem o 9.
  if (localLength === 9 && firstSubscriberDigit === '9') {
    forms.add(digits.slice(0, subscriberOffset) + digits.slice(subscriberOffset + 1));
  }

  for (const form of Array.from(forms)) forms.add('+' + form);
  return Array.from(forms);
}
