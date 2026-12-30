import type { Container } from '../../../api/generated/models';

export const portLabels = ({ ports }: Container): string[] => [
  ...new Set(
    (ports ?? []).map(
      (port) => `${port.public ? `${port.public}:${port.private}` : port.private}/${port.type}`
    )
  ),
];
