export interface DashboardServer {
  id: number;
  is_active: boolean;
}

export interface HealthSummary {
  totalStacks: number;
  healthyStacks: number;
  startingStacks: number;
  unhealthyStacks: number;
  serversWithErrors: number;
  serversLoading: number;
  serversOnline: number;
  totalActiveServers: number;
  totalOfflineServers: number;
  actuallyReachableServers: number;
}

export interface DashboardStat {
  name: string;
  value: string;
  subtitle?: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  color: 'info' | 'success' | 'warning' | 'danger' | 'neutral';
  trend: 'good' | 'warning' | 'neutral';
}
