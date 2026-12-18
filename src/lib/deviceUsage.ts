export type UsageLevel = 'ok' | 'warning' | 'critical';

// From which value a hardware stat is shown orange (warning) and red (critical).
// Load in percent; temperature in °C (a Raspberry Pi throttles at 80 °C, soft limit 60–70 °C).
const THRESHOLDS = {
  cpu: [70, 90],
  memory: [70, 90],
  storage: [80, 95],
  temperature: [70, 80],
} as const;

export const usageLevel = (kind: keyof typeof THRESHOLDS, value: number | undefined): UsageLevel => {
  if (value === undefined || !Number.isFinite(value)) return 'ok';
  const [warning, critical] = THRESHOLDS[kind];
  return value >= critical ? 'critical' : value >= warning ? 'warning' : 'ok';
};

/** Megabytes (as the device reports them) for display: "361 MB", "1.7 GB". */
export const formatMegabytes = (value: unknown): string => {
  const megabytes = value === null || value === undefined || value === '' ? NaN : Number(value);
  if (!Number.isFinite(megabytes)) return '—';
  if (megabytes >= 1000) return `${(megabytes / 1000).toFixed(1)} GB`;
  return `${Math.round(megabytes)} MB`;
};
