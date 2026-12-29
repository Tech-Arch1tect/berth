export function quoteArg(arg: string): string {
  if (/^[a-zA-Z0-9_./=:@%+,-]+$/.test(arg)) return arg;
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

export function splitArgs(input: string): string[] {
  const args: string[] = [];
  let current: string | null = null;
  let quote: string | null = null;

  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (char === '\\' && quote !== "'" && i + 1 < input.length) {
      current = (current ?? '') + input[++i];
    } else if (quote ? char === quote : char === '"' || char === "'") {
      quote = quote ? null : char;
      current ??= '';
    } else if (/\s/.test(char) && !quote) {
      if (current !== null) args.push(current);
      current = null;
    } else {
      current = (current ?? '') + char;
    }
  }
  return current === null ? args : [...args, current];
}
