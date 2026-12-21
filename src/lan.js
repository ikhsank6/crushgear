export const lanPath = '/gear-lan';
export const validPin = pin => typeof pin === 'string' && /^\d{6}$/.test(pin);
export const playerName = value => {
  if (typeof value !== 'string') return '';
  const name = value.trim().replace(/\s+/g, ' ');
  return name.length <= 16 && /[\p{L}\p{N}]/u.test(name) && !/[\p{Cc}\p{Bidi_Control}]/u.test(name) ? name : '';
};
