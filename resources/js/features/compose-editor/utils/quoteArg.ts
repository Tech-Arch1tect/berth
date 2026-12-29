export function quoteArg(arg: string): string {
  if (/^[a-zA-Z0-9_./=:@%+,-]+$/.test(arg)) return arg;
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}
