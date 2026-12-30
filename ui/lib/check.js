export const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

export function check(isFine, message) {
  if (!isFine) throw new Error(message);
}

export function checkObject(value, name) {
  check(isObject(value), `${name} must be an object`);
  return value;
}
