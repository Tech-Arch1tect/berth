export const isWithin = (path: string, parent: string) =>
  path === parent || path.startsWith(`${parent}/`);

export const movedPath = (path: string, from: string, to: string) =>
  isWithin(path, from) ? to + path.slice(from.length) : path;
