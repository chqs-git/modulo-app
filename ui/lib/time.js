const UNITS = [
  { name: 'd', ms: 86_400_000 },
  { name: 'h', ms: 3_600_000 },
  { name: 'm', ms: 60_000 },
];

export function timeSince(then, now = Date.now()) {
  const passed = now - then;
  const unit = UNITS.find(({ ms }) => passed >= ms);
  return unit ? `${Math.floor(passed / unit.ms)}${unit.name}` : 'now';
}
