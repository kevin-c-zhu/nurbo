// When the Relationships page flags people (see relationshipFlag in
// lib/relationships.ts), chosen on the Settings page and saved to the
// student's account (see lib/account-data.ts). Each is a number of days after
// Last contacted, from a short list of choices; OFF turns that kind of flag
// off, and with both off there are no flags at all.

export const OFF = 0;

export type FlagSettings = {
  // For people still at Sent, who haven't been met yet.
  followUpDays: number;
  // For people met: Met, Warm, Strong or Close.
  checkInDays: number;
};

// For students who haven't chosen. The database saves no choice as NULL
// rather than these numbers, so changing them here changes it for everyone
// who hasn't chosen.
export const DEFAULT_FLAG_SETTINGS: FlagSettings = { followUpDays: 7, checkInDays: 90 };

export type FlagChoice = { days: number; label: string };

export const FOLLOW_UP_CHOICES: FlagChoice[] = [
  { days: 3, label: "After 3 days" },
  { days: 5, label: "After 5 days" },
  { days: 7, label: "After 1 week" },
  { days: 14, label: "After 2 weeks" },
  { days: OFF, label: "Off" },
];

export const CHECK_IN_CHOICES: FlagChoice[] = [
  { days: 30, label: "After 1 month" },
  { days: 60, label: "After 2 months" },
  { days: 90, label: "After 3 months" },
  { days: 180, label: "After 6 months" },
  { days: 365, label: "After 1 year" },
  { days: OFF, label: "Off" },
];

function isChoice(value: unknown, choices: FlagChoice[]): value is number {
  return choices.some((choice) => choice.days === value);
}

// The settings, or null unless both are one of their choices.
export function readFlagSettings(value: unknown): FlagSettings | null {
  if (typeof value !== "object" || value === null) return null;
  const { followUpDays, checkInDays } = value as Record<string, unknown>;
  return isChoice(followUpDays, FOLLOW_UP_CHOICES) && isChoice(checkInDays, CHECK_IN_CHOICES)
    ? { followUpDays, checkInDays }
    : null;
}

export function hasFlags(settings: FlagSettings): boolean {
  return settings.followUpDays !== OFF || settings.checkInDays !== OFF;
}
