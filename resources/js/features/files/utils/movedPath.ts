export const isWithin = (path: string, parent: string) =>
  path === parent || path.startsWith(`${parent}/`);

export const parentOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0));

export const joinPath = (directory: string, name: string) =>
  directory ? `${directory}/${name}` : name;

export const movedPath = (path: string, from: string, to: string) =>
  isWithin(path, from) ? to + path.slice(from.length) : path;
