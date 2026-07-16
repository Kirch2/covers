export function leftPad(num: number | string, length = 2, char = '0'): string {
  const str = String(num);
  return str.length >= length ? str : char.repeat(length - str.length) + str;
} 