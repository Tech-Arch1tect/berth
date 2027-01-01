import type { ComponentType, ReactNode } from 'react';
import { cn } from '../utils/cn';

type IconType = ComponentType<{ className?: string }>;
export type Tone = 'neutral' | 'success' | 'info' | 'warning' | 'danger';

export function DetailPage({
  icon: Icon,
  title,
  subtitle,
  children,
}: {
  icon?: IconType;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="h-full overflow-auto p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center gap-4">
          {Icon && (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg surface-info text-info">
              <Icon className="h-6 w-6" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="break-all text-xl font-bold text-strong">{title}</h2>
            <div className="flex flex-wrap items-center gap-2 text-sm text-subtle">{subtitle}</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Card({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      {title && <h3 className="mb-3 text-sm font-semibold text-strong">{title}</h3>}
      {children}
    </section>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-subtle">{title}</h4>
      {children}
    </section>
  );
}

export function Rows({ values }: { values: Record<string, ReactNode> }) {
  return (
    <dl className="space-y-2 text-sm">
      {Object.entries(values).map(
        ([label, value]) =>
          value && (
            <div key={label} className="flex justify-between gap-4">
              <dt className="shrink-0 text-muted">{label}</dt>
              <dd className="break-all text-right font-mono text-xs text-strong">{value}</dd>
            </div>
          )
      )}
    </dl>
  );
}

export function DetailList({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="divide-y divide-zinc-200 dark:divide-zinc-700">
      {rows.map(
        ([label, value]) =>
          value && (
            <div key={label} className="py-2">
              <dt className="text-xs font-medium uppercase tracking-wider text-muted">{label}</dt>
              <dd className="mt-1 text-sm text-standard">{value}</dd>
            </div>
          )
      )}
    </dl>
  );
}

export function JsonBlock({ text }: { text: string }) {
  let shown = text;
  try {
    shown = JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    shown = text;
  }
  return <pre className="overflow-x-auto rounded p-3 text-xs surface-code">{shown}</pre>;
}

export function KeyValueCard({
  title,
  values,
}: {
  title?: string;
  values?: Record<string, string> | null;
}) {
  const entries = Object.entries(values ?? {});
  if (entries.length === 0) return null;
  return (
    <Card title={title}>
      <div className="space-y-1 break-all font-mono text-xs">
        {entries.map(([key, value]) => (
          <div key={key}>
            <span className="text-muted">{key}</span>
            <span className="text-subtle">=</span>
            <span className="text-strong">{value}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function Tag({
  tone = 'neutral',
  icon: Icon,
  title,
  className,
  children,
}: {
  tone?: Tone;
  icon?: IconType;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span title={title} className={cn(`tag tag-${tone}`, className)}>
      {Icon && <Icon className="h-3 w-3 shrink-0" />}
      {children}
    </span>
  );
}
