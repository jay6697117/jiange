export const SKILL_CODES: Partial<Record<string, 0 | 1 | 2 | 3>> = {
  KeyQ: 0, Space: 1, Digit4: 1, KeyE: 2, KeyR: 3,
};

export const MANDATE_SLOT_LOCK_MS = 500;
export const MANDATE_KEYS = ['Z', 'X', 'C'] as const;
export const MANDATE_RESERVE_KEY = 'T';
export const MANDATE_RESERVE_CODE = 'KeyT';
export const CLEANSE_KEY = 'V';
export const CLEANSE_CODE = 'KeyV';
export const MANDATE_CODES: Partial<Record<string, 0 | 1 | 2>> = {
  KeyZ: 0, KeyX: 1, KeyC: 2,
};
