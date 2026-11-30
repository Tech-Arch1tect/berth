export const GENERATED_LENGTH_MIN = 4;
export const GENERATED_LENGTH_MAX = 256;

export interface GenerateSettings {
  length: number;
  lowercase: boolean;
  uppercase: boolean;
  digits: boolean;
  symbols: boolean;
  exclude_ambiguous: boolean;
}

export const DEFAULT_GENERATE_SETTINGS: GenerateSettings = {
  length: 32,
  lowercase: true,
  uppercase: true,
  digits: true,
  symbols: false,
  exclude_ambiguous: false,
};

export function generateSettingsError(settings: GenerateSettings): string | null {
  if (
    !Number.isInteger(settings.length) ||
    settings.length < GENERATED_LENGTH_MIN ||
    settings.length > GENERATED_LENGTH_MAX
  ) {
    return `Length must be between ${GENERATED_LENGTH_MIN} and ${GENERATED_LENGTH_MAX}`;
  }
  if (!settings.lowercase && !settings.uppercase && !settings.digits && !settings.symbols) {
    return 'Choose at least one of lowercase, uppercase, digits or symbols';
  }
  return null;
}
