const SECRET_NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/;

export function secretNameError(name: string): string | null {
  if (name.length === 0) return 'Name is required';
  if (!SECRET_NAME.test(name)) {
    return 'Use up to 128 letters, digits, dots, dashes or underscores, not starting with a dot';
  }
  return null;
}
