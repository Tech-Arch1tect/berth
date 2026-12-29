export type SidebarSelection =
  | { type: 'services' }
  | { type: 'service'; serviceName: string }
  | { type: 'resources' }
  | { type: 'network'; networkName: string }
  | { type: 'volume'; volumeName: string }
  | { type: 'environment' }
  | { type: 'overview' }
  | { type: 'logs' }
  | { type: 'files' }
  | { type: 'secrets' }
  | { type: 'stats' }
  | { type: 'security' }
  | { type: 'images' }
  | { type: 'backups' };
