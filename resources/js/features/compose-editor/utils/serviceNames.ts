export function serviceNameError(name: string, taken: string[]): string | undefined {
  if (!name) return 'Enter a name';
  if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name)) {
    return 'Start with a letter and use only letters, numbers, hyphens and underscores';
  }
  return taken.includes(name) ? 'A service with this name already exists' : undefined;
}
