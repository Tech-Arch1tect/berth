import { formatDistanceToNow } from 'date-fns';
import {
  ComputerDesktopIcon,
  CpuChipIcon,
  DevicePhoneMobileIcon,
  DeviceTabletIcon,
  InformationCircleIcon,
} from '@heroicons/react/24/outline';
import { cn } from '../../../shared/utils/cn';
import { theme } from '../../../shared/theme';
import { AdminPage } from '../../../shared/components/AdminPage';
import { Button } from '../../../shared/components/Button';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { EmptyState } from '../../../shared/components/EmptyState';
import { useDeleteConfirm } from '../../../shared/hooks/useDeleteConfirm';
import {
  useGetApiV1Sessions,
  postApiV1SessionsRevoke,
  postApiV1SessionsRevokeAllOthers,
  getGetApiV1SessionsQueryKey,
} from '../../../api/generated/sessions/sessions';
import type { SessionItem } from '../../../api/generated/models';

const relative = (date: string) => formatDistanceToNow(new Date(date), { addSuffix: true });
const sessionLabel = (session: SessionItem) =>
  `${session.browser} on ${session.os} (${session.ip_address})`;

const deviceIcon = (session: SessionItem) => {
  if (session.bot) return CpuChipIcon;
  if (session.mobile) return DevicePhoneMobileIcon;
  if (session.tablet) return DeviceTabletIcon;
  return ComputerDesktopIcon;
};

export default function SessionsIndex() {
  const sessionsQuery = useGetApiV1Sessions();
  const sessions = sessionsQuery.data?.data?.sessions ?? [];
  const others = sessions.filter((session) => !session.current).length;
  const invalidate = [getGetApiV1SessionsQueryKey()];

  const revocation = useDeleteConfirm<SessionItem>({
    title: 'Revoke Session',
    message: (session) =>
      `Are you sure you want to revoke the session for ${sessionLabel(session)}? That device is signed out.`,
    confirmText: 'Revoke',
    remove: (session) => postApiV1SessionsRevoke({ session_id: session.id }),
    invalidate,
    failure: 'Failed to revoke the session',
  });
  const bulkRevocation = useDeleteConfirm<number>({
    title: 'Revoke All Other Sessions',
    message: (count) =>
      `Are you sure you want to revoke every other session (${count})? All your other devices are signed out.`,
    confirmText: 'Revoke All',
    remove: () => postApiV1SessionsRevokeAllOthers({}),
    invalidate,
    failure: 'Failed to revoke the sessions',
  });

  const tag = (text: string, tone: 'neutral' | 'info' | 'success' = 'neutral') => (
    <span className={cn(theme.badges.tag.base, theme.badges.tag[tone])}>{text}</span>
  );

  return (
    <>
      <AdminPage
        title="Active Sessions"
        description="If you see a session you don't recognise, revoke it immediately. Revoke all others if you suspect unauthorised access."
        extraActions={
          others > 0 && (
            <Button
              tone="danger"
              onClick={() => {
                revocation.clearError();
                bulkRevocation.ask(others);
              }}
            >
              Revoke All Others
            </Button>
          )
        }
        query={sessionsQuery}
        error={revocation.error ?? bulkRevocation.error}
      >
        {sessions.length === 0 ? (
          <EmptyState
            icon={InformationCircleIcon}
            title="No active sessions found"
            description="This might indicate a configuration issue with session tracking."
            variant="info"
          />
        ) : (
          <ul className={cn(theme.table.panel, theme.table.body)}>
            {sessions.map((session) => {
              const DeviceIcon = deviceIcon(session);
              return (
                <li
                  key={session.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="flex min-w-0 items-start gap-4">
                    <DeviceIcon className={cn('h-8 w-8 flex-shrink-0', theme.text.muted)} />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex flex-wrap items-center gap-2">
                        <p className={cn('text-sm font-medium', theme.text.strong)}>
                          {session.browser}
                        </p>
                        {tag(session.device_type, session.desktop ? 'neutral' : 'info')}
                        {tag(session.type.toUpperCase())}
                        {session.current && tag('Current Session', 'success')}
                      </div>
                      <p className={cn('text-sm', theme.text.muted)}>
                        {session.os} · {session.device} ·{' '}
                        <span className="font-mono">{session.ip_address}</span>
                        {!/unknown/i.test(session.location) && <> · {session.location}</>}
                      </p>
                      <p className={cn('mt-0.5 text-xs', theme.text.subtle)}>
                        Active {relative(session.last_used)} · Signed in{' '}
                        {relative(session.created_at)} · Expires {relative(session.expires_at)}
                      </p>
                    </div>
                  </div>
                  {!session.current && (
                    <Button
                      tone="danger"
                      className="self-end sm:self-auto"
                      onClick={() => {
                        bulkRevocation.clearError();
                        revocation.ask(session);
                      }}
                      aria-label={`Revoke ${sessionLabel(session)}`}
                    >
                      Revoke
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </AdminPage>

      <ConfirmationModal {...revocation.dialog} />
      <ConfirmationModal {...bulkRevocation.dialog} />
    </>
  );
}
