const CATEGORY_LABELS: Record<string, string> = {
  auth: 'Authentication',
  user_mgmt: 'User Management',
  rbac: 'RBAC',
  server: 'Server',
  file: 'File Operations',
  api: 'API Tokens',
  apikey: 'API Keys',
  stack: 'Stacks',
  docker: 'Docker',
  authorization: 'Denied Access',
  backup: 'Backups',
  registry: 'Registries',
  monitoring: 'Monitoring',
  notification: 'Notifications',
  migration: 'Data Migration',
  unknown: 'Uncategorised',
};

export const categoryLabel = (category: string) => CATEGORY_LABELS[category] ?? category;

export function categoryOptions(counts: Record<string, number> | undefined, selected: string) {
  const present = new Set(Object.keys(counts ?? CATEGORY_LABELS));
  if (selected) present.add(selected);
  return [...present]
    .map((value) => ({ value, label: categoryLabel(value), count: counts?.[value] }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
