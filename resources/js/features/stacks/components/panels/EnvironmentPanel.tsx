import { useState } from 'react';
import { Cog6ToothIcon } from '@heroicons/react/24/outline';
import type {
  EnvironmentVariable,
  StackEnvironmentDataServices,
} from '../../../../api/generated/models';
import { EmptyState } from '../../../../shared/components/EmptyState';
import { LoadError } from '../../../../shared/components/LoadError';
import { LoadingSpinner } from '../../../../shared/components/LoadingSpinner';
import { TextField } from '../../../../shared/components/TextField';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { Loadable } from '../../hooks/stackQueries';
import { Card, DetailPage, Tag } from '../../../../shared/components/Details';

const count = (number: number, noun: string) => `${number} ${noun}${number === 1 ? '' : 's'}`;

export const VariableList = ({ variables }: { variables: EnvironmentVariable[] }) => (
  <dl className="divide-y divide-zinc-100 font-mono text-sm dark:divide-zinc-800">
    {variables.map(({ key, value, source }) => (
      <div key={key} className="flex flex-wrap items-start gap-x-4 gap-y-1 py-2">
        <dt className={theme.text.strong}>{key}</dt>
        <dd className={cn('min-w-0 flex-1 break-all', theme.text.muted)}>
          {value || <span className="italic">(empty)</span>}
        </dd>
        <Tag tone={source === 'compose' ? 'info' : 'neutral'}>
          {source === 'compose' ? 'compose file' : 'container'}
        </Tag>
      </div>
    ))}
  </dl>
);

export function EnvironmentPanel({
  environment,
}: {
  environment: Loadable<StackEnvironmentDataServices>;
}) {
  const [search, setSearch] = useState('');
  const services = Object.entries(environment.data ?? {})
    .map(([name, entries]) => ({
      name,
      variables: [...(entries[0]?.variables ?? [])].sort(
        (a, b) => Number(b.source === 'compose') - Number(a.source === 'compose')
      ),
    }))
    .filter(({ variables }) => variables.length > 0);
  const total = services.reduce((sum, { variables }) => sum + variables.length, 0);
  const wanted = search.toLowerCase();
  const shown = services
    .map(({ name, variables }) => ({
      name,
      variables: variables.filter(({ key, value }) =>
        `${key}\n${value}`.toLowerCase().includes(wanted)
      ),
    }))
    .filter(({ variables }) => variables.length > 0);

  return (
    <DetailPage
      title="Environment Variables"
      subtitle={
        environment.data &&
        `${count(total, 'variable')} across ${count(services.length, 'service')}`
      }
    >
      <LoadError what="environment variables" query={environment} />
      {!environment.data && !environment.error && (
        <LoadingSpinner size="sm" text="Loading environment variables..." />
      )}
      {environment.data && total === 0 && (
        <EmptyState
          icon={Cog6ToothIcon}
          title="No environment variables"
          description="No environment variables defined for this stack."
        />
      )}
      {total > 0 && <TextField label="Search variables" value={search} onChange={setSearch} />}
      {total > 0 && shown.length === 0 && (
        <p className={cn('text-sm', theme.text.subtle)}>No variable matches your search.</p>
      )}
      {shown.map(({ name, variables }) => (
        <Card key={name} title={`${name} (${variables.length})`}>
          <VariableList variables={variables} />
        </Card>
      ))}
    </DetailPage>
  );
}
