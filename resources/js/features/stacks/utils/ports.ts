import type { Container, Port } from '../../../api/generated/models';

const isLocalOnly = ({ host_ip: address = '' }: Port) =>
  address.startsWith('127.') || address === '::1';

export function publishedPorts(containers: Container[]) {
  const labels = new Map<string, boolean>();
  for (const port of containers.flatMap(({ ports }) => ports ?? [])) {
    if (!port.public) continue;
    const label = port.type === 'tcp' ? `${port.public}` : `${port.public}/${port.type}`;
    labels.set(label, isLocalOnly(port) && (labels.get(label) ?? true));
  }
  const withLocal = (wanted: boolean) =>
    [...labels].filter(([, local]) => local === wanted).map(([label]) => label);
  return { reachable: withLocal(false), local: withLocal(true) };
}

export const portLabels = ({ ports }: Container): string[] => [
  ...new Set(
    (ports ?? []).map(
      (port) => `${port.public ? `${port.public}:${port.private}` : port.private}/${port.type}`
    )
  ),
];
