export interface FieldProps<T> {
  value: T | null | undefined;
  onChange: (value: T | undefined) => void;
}

export function fieldsOf<T extends object>(
  config: T | null | undefined,
  update: (changes: Partial<T>) => void
) {
  return <K extends keyof T>(key: K, empty?: T[K]) => ({
    value: config?.[key] as NonNullable<T[K]> | null | undefined,
    onChange: (value: NonNullable<T[K]> | undefined) =>
      update({ [key]: value ?? empty } as Partial<T>),
  });
}

export const replaceAt = <T>(items: T[], index: number, item: T) =>
  items.map((other, i) => (i === index ? item : other));
export const removeAt = <T>(items: T[], index: number) => items.filter((_, i) => i !== index);

export function without<T>(entries: Record<string, T>, name: string): Record<string, T> {
  const { [name]: _, ...rest } = entries;
  return rest;
}
