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
}
