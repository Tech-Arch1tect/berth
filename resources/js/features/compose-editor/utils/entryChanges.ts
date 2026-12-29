export function changedEntries<T>(
  original: Record<string, T> = {},
  next: Record<string, T>
): Record<string, T | null> {
  const changes: Record<string, T | null> = {};
  for (const [name, value] of Object.entries(next)) {
    if (!(name in original) || JSON.stringify(original[name]) !== JSON.stringify(value)) {
      changes[name] = value;
    }
  }
  for (const name of Object.keys(original)) {
    if (!(name in next)) changes[name] = null;
  }
  return changes;
}

export function applyEntryChanges<T>(
  original: Record<string, T> = {},
  changes: Record<string, T | null> = {}
): Record<string, T> {
  return Object.fromEntries(
    Object.entries({ ...original, ...changes }).filter(
      (entry): entry is [string, T] => entry[1] !== null
    )
  );
}
