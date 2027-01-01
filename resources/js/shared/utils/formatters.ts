const BYTE_UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];

export const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
  return `${parseFloat((bytes / 1024 ** unit).toFixed(1))} ${BYTE_UNITS[unit]}`;
};

export const formatNumber = (num: number): string => {
  return num.toLocaleString();
};

export const formatCpu = (cores: number): string => {
  if (cores > 0 && cores < 0.0005) return '<0.1%';
  return `${(cores * 100).toFixed(cores < 0.1 ? 1 : 0)}%`;
};

export const formatDate = (dateString: string): string => {
  try {
    const date = new Date(dateString);
    return date.toLocaleDateString() + ' ' + date.toLocaleTimeString();
  } catch {
    return dateString;
  }
};

export const formatDay = (dateString: string): string =>
  new Date(dateString).toLocaleDateString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

export const formatDuration = (seconds: number): string => {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
};

export const formatUptime = (since: string | number): string => {
  const minutes = Math.floor((Date.now() - new Date(since).getTime()) / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ${hours % 24}h`;
  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  return `${minutes}m`;
};

export const countOf = (count: number, noun: string, plural = `${noun}s`): string =>
  `${count} ${count === 1 ? noun : plural}`;

export const timesOf = (count: number): string => (count === 1 ? 'once' : `${count} times`);

export const formatRelativeTime = (dateString: string): string => {
  const date = new Date(dateString);
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diff < 60) return 'just now';
  if (diff < 3600) return `${countOf(Math.floor(diff / 60), 'minute')} ago`;
  if (diff < 86400) return `${countOf(Math.floor(diff / 3600), 'hour')} ago`;
  return `${countOf(Math.floor(diff / 86400), 'day')} ago`;
};
