import type { ComposeService, StackDetails } from '../../../api/generated/models';
import { portLabels } from './ports';
import { isRunning } from './statusHelpers';

const serviceLines = ({ name, image, containers = [] }: ComposeService) => [
  `### ${name}`,
  '',
  ...(image ? [`- **Image**: ${image}`] : []),
  ...(containers.length > 0
    ? [`- **Containers**: ${containers.filter(isRunning).length}/${containers.length} running`]
    : []),
  ...containers.flatMap((container) => {
    const ports = portLabels(container);
    return [
      `  - ${container.name} (${container.state})`,
      ...(ports.length > 0 ? [`    - **Ports**: ${ports.join(', ')}`] : []),
      ...(container.health?.status ? [`    - **Health**: ${container.health.status}`] : []),
    ];
  }),
  '',
];

export const generateStackDocumentation = (stack: StackDetails): string =>
  [
    `# ${stack.name} Stack Documentation`,
    '',
    `**Generated**: ${new Date().toLocaleString()}`,
    '',
    '## Stack Information',
    '',
    `- **Name**: ${stack.name}`,
    `- **Server**: ${stack.server_name}`,
    `- **Path**: ${stack.path}`,
    `- **Compose File**: ${stack.compose_file}`,
    '',
    '## Services',
    '',
    ...(stack.services ?? []).flatMap(serviceLines),
  ].join('\n');
