/**
 * Account → Settings: Academic, Data & privacy, Notifications, Help and About.
 * Appearance is its own page now (Themes, features/profile/ThemesPage).
 *
 * Data & privacy carries what an account does: sign-in, sync and its
 * conflicts, export and deletion. Everything else is local to this device.
 */

import { AuthUnreachable } from './AuthUnreachable.js';
import {
  Bell,
  CloudUpload,
  Database,
  Download,
  GraduationCap,
  Info,
  LifeBuoy,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { GradToolsLogo } from '../../brand/GradToolsLogo.js';
import { Badge } from '../../components/ui/badge.js';
import { Button } from '../../components/ui/button.js';
import { Card } from '../../components/ui/card.js';
import { ConfirmDialog } from '../../components/ui/dialog.js';
import { Callout, toast } from '../../components/ui/feedback.js';
import { IconTile, PageHeader, SectionTitle } from '../../components/ui/page.js';
import { PageSkeleton } from '../../components/ui/skeleton.js';
import { SYNC_LABEL } from '../../domain/auth.js';
import type { ConflictResolution } from '../../domain/sync.js';
import { cn } from '../../lib/cn.js';
import { NotificationSettings } from '../announcements/NotificationsPage.js';
import { PreLoginReport } from '../support/PreLoginReport.js';
import { SupportPanel } from '../support/SupportPanel.js';
import { AcademicSettings, SupportNote } from '../profile/ProfilePage.js';
import { useAuth } from './AuthContext.js';
import { DivergenceCard } from './DivergenceCard.js';
import { LegacyDataOffer } from './LegacyDataOffer.js';
import { accountsEnabled } from '../../lib/accounts.js';
import { LocalBackupCard } from './LocalBackupCard.js';
import { useSync } from './useSync.js';

const PROVIDER_LABEL: Record<string, string> = {
  google: 'Google',
  email: 'Email and password',
};

function summarise(data: Record<string, unknown> | null): string {
  if (data === null) return 'deleted';
  const parts = Object.entries(data)
    .filter(([key]) => key !== 'profileId' && key !== 'updatedAt')
    .slice(0, 4)
    .map(([key, value]) => `${key} ${String(value)}`);
  return parts.length === 0 ? 'no details' : parts.join(', ');
}

const PROFILE_FIELD_LABEL: Record<string, string> = {
  displayName: 'Name',
  usn: 'USN',
  collegeName: 'College',
  schemeId: 'Scheme',
  programme: 'Programme',
  branch: 'Branch',
  currentSemester: 'Current semester',
  admissionYear: 'Admission year',
  expectedPassoutYear: 'Expected passout year',
  entryRoute: 'Entry route',
  identityConfirmedAt: 'Identity confirmed',
};

function profileValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return 'Not set';
  if (key === 'entryRoute') return value === 'puc' ? 'PUC' : value === 'diploma' ? 'Diploma' : '—';
  return String(value);
}

/** The profile fields the two copies disagree on, both sides shown. */
function ProfileConflictDiff({
  local,
  server,
}: {
  readonly local: Record<string, unknown> | null;
  readonly server: Record<string, unknown> | null;
}) {
  const keys = Object.keys(PROFILE_FIELD_LABEL).filter((key) => local?.[key] !== server?.[key]);
  return (
    <table className="mt-3 w-full text-left text-[12px] [overflow-wrap:anywhere]">
      <thead className="text-ink-3">
        <tr>
          <th scope="col" className="py-1 font-medium">
            Field
          </th>
          <th scope="col" className="py-1 font-medium">
            This device
          </th>
          <th scope="col" className="py-1 font-medium">
            Your account
          </th>
        </tr>
      </thead>
      <tbody>
        {keys.map((key) => (
          <tr key={key} className="border-t">
            <th scope="row" className="py-1 pr-2 font-medium">
              {PROFILE_FIELD_LABEL[key]}
            </th>
            <td className="py-1 pr-2">{profileValue(key, local?.[key])}</td>
            <td className="py-1">{profileValue(key, server?.[key])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const SECTIONS = [
  { key: 'academic', label: 'Academic', icon: GraduationCap },
  { key: 'data', label: 'Data & privacy', icon: Database },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'support', label: 'Help & Support', icon: LifeBuoy },
  { key: 'about', label: 'About', icon: Info },
] as const satisfies readonly { key: string; label: string; icon: LucideIcon }[];
type SectionKey = (typeof SECTIONS)[number]['key'];

/** Without accounts a report goes to the public endpoint: nobody is signed in to own it. */
function Support({ incidentId }: { readonly incidentId: string | undefined }) {
  if (accountsEnabled()) return <SupportPanel activeIncidentId={incidentId} />;
  return (
    <Card className="p-6">
      <PreLoginReport standalone incidentId={incidentId} />
    </Card>
  );
}

export function AccountPage() {
  const { state, adapter, signOut } = useAuth();
  const sync = useSync();
  const [params, setParams] = useSearchParams();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [profileChoice, setProfileChoice] = useState<ConflictResolution | null>(null);
  const [resolving, setResolving] = useState(false);

  if (state.status === 'restoring') return <PageSkeleton label="Checking your session" />;
  /* Appearance moved to its own page; old links still land there. */
  if (params.get('section') === 'appearance') return <Navigate to="/themes" replace />;

  /*
   * Says exactly what happened. Offline the device is signed out at once, but
   * the session on the server ends only when it can be reached — and saying
   * "signed out" without that qualifier would claim a revocation that has not
   * happened.
   */
  const leave = (): void => {
    void signOut().then(({ revoked }) => {
      if (revoked) toast('Signed out', { tone: 'neutral' });
      else
        toast('Signed out on this device', {
          tone: 'neutral',
          description:
            'GradTools will end the session on its servers the next time it is online. Your records stay on this device.',
        });
    });
  };

  const signedIn = state.status === 'signed_in';
  const identity = signedIn ? state.identity : null;
  const requested = params.get('section');
  const section: SectionKey = SECTIONS.find((entry) => entry.key === requested)?.key ?? 'academic';
  const conflicts = signedIn ? sync.state.conflicts.length : 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={accountsEnabled() ? 'Account' : 'On this device'}
        title="Settings"
        description="Manage your academic configuration, data and notifications. Themes have their own page."
        actions={
          signedIn ? (
            <div className="flex flex-wrap gap-2">
              <Badge tone="success">Signed in</Badge>
              <Badge
                tone={
                  sync.state.status === 'failed' || sync.state.status === 'conflicts'
                    ? 'warning'
                    : 'neutral'
                }
              >
                {SYNC_LABEL[sync.state.status]}
              </Badge>
            </div>
          ) : state.status === 'expired' ? (
            <Badge tone="warning">Sign-in not confirmed</Badge>
          ) : adapter !== null ? (
            <Badge>On this device only</Badge>
          ) : undefined
        }
      />

      {/*
        SIGN IN / CREATE ACCOUNT, MADE DISCOVERABLE.
        The account exists but GradTools is local-first, so nothing forces a
        student to it. The only prompt used to live inside the "Data & privacy"
        tab, which the page does not open by default — so a signed-out student
        never saw it. Surfaced here, at the top of the Account page and on every
        section, whenever a provider is configured and no one is signed in.
      */}
      {!signedIn && adapter !== null && (
        <Card className="p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <IconTile tone="accent" size="lg">
                <CloudUpload />
              </IconTile>
              <div>
                <h2 className="text-[15px] font-semibold">Sign in or create an account</h2>
                <p className="mt-1 max-w-xl text-[13px] text-ink-2">
                  An account syncs your records across your devices. GradTools works exactly the
                  same on this device without one — signing in is optional.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button asChild variant="primary" icon={<LogIn />}>
                <Link to="/sign-in">Sign in</Link>
              </Button>
              <Button asChild variant="secondary" icon={<UserPlus />}>
                <Link to="/sign-up">Create account</Link>
              </Button>
            </div>
          </div>
        </Card>
      )}

      <LegacyDataOffer />

      <AuthUnreachable />
      {/* Diagnostic builds only: a build-time constant, so normal builds drop it. */}
      {import.meta.env.VITE_DIAGNOSTICS === '1' && (
        <Button asChild variant="secondary" className="self-start">
          <Link to="/diagnostics">Authentication Diagnostics</Link>
        </Button>
      )}

      {state.status === 'expired' && (
        <Callout
          tone="warning"
          action={
            <Button size="sm" variant="secondary" icon={<LogOut />} onClick={leave}>
              Sign out on this device
            </Button>
          }
        >
          Your session could not be verified. If you are offline, reconnect and reload; otherwise
          sign in again to resume syncing. You can sign out of this device now, offline.
        </Callout>
      )}

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Settings sections" className="h-fit min-w-0 lg:sticky lg:top-6">
          <ul className="relative -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 scroll-quiet lg:flex-col">
            {SECTIONS.map((item) => {
              const active = section === item.key;
              return (
                <li key={item.key} className="shrink-0">
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() =>
                      setParams(item.key === 'academic' ? {} : { section: item.key }, {
                        replace: true,
                      })
                    }
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium whitespace-nowrap transition-colors',
                      active
                        ? 'bg-accent-weak text-accent-ink'
                        : 'text-ink-2 hover:bg-sunken hover:text-ink',
                    )}
                  >
                    <item.icon className="size-4" aria-hidden="true" /> {item.label}
                    {item.key === 'data' && conflicts > 0 && (
                      <Badge tone="warning" className="ml-auto">
                        {conflicts}
                        <span className="sr-only"> records need attention</span>
                      </Badge>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div key={section} className="flex min-w-0 animate-rise flex-col gap-4">
          {section === 'academic' && <AcademicSettings />}
          {section === 'notifications' && <NotificationSettings />}
          {section === 'support' && <Support incidentId={params.get('incident') ?? undefined} />}
          {section === 'data' &&
            (state.status === 'offline' ? (
              <Card className="p-6">
                <SectionTitle>Signed in, offline</SectionTitle>
                <p className="max-w-xl text-[13px] text-ink-2">
                  {state.identity.email ?? 'Your account'} — the records below are the ones saved on
                  this device. Syncing, signing out and deleting the account need a connection; they
                  come back when you are online.
                </p>
              </Card>
            ) : !accountsEnabled() ? null : identity === null ? (
              <Card className="p-6">
                <div className="flex items-start gap-3">
                  <IconTile tone="accent" size="lg">
                    <CloudUpload />
                  </IconTile>
                  <div>
                    <h2 className="text-[15px] font-semibold">Sign in</h2>
                    <p className="mt-1 max-w-xl text-[13px] text-ink-2">
                      An account syncs your records between devices. Without one, GradTools works
                      exactly the same on this device.
                    </p>
                    <Button asChild variant="primary" className="mt-4">
                      <Link to="/sign-in">Sign in or create an account</Link>
                    </Button>
                  </div>
                </div>
              </Card>
            ) : (
              <>
                <Card className="p-6">
                  <SectionTitle>Signed in</SectionTitle>
                  <dl className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <dt className="text-[12px] text-ink-3">Signed in with</dt>
                      <dd className="mt-0.5 text-[13px] font-medium">
                        {identity.provider === null
                          ? 'An email address'
                          : (PROVIDER_LABEL[identity.provider] ?? identity.provider)}
                      </dd>
                    </div>
                    {identity.email !== null && (
                      <div className="min-w-0">
                        <dt className="text-[12px] text-ink-3">Email</dt>
                        <dd className="mt-0.5 truncate text-[13px] font-medium">
                          {identity.email}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className="text-[12px] text-ink-3">Sync</dt>
                      <dd className="mt-1">
                        <Badge
                          tone={
                            sync.state.status === 'failed' || sync.state.status === 'needs_terms'
                              ? 'warning'
                              : sync.state.status === 'synced'
                                ? 'success'
                                : 'neutral'
                          }
                        >
                          {SYNC_LABEL[sync.state.status]}
                        </Badge>
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <Button
                      icon={<RefreshCw />}
                      loading={sync.state.status === 'syncing'}
                      disabled={deleting}
                      onClick={() => void sync.syncNow()}
                    >
                      Sync now
                    </Button>
                  </div>
                  {sync.state.status === 'needs_terms' && (
                    <Callout tone="warning" className="mt-4">
                      Syncing needs the latest Terms &amp; Conditions. Your records stay safe on
                      this device meanwhile.{' '}
                      <Link
                        to="/terms"
                        className="font-medium text-accent-ink underline-offset-4 hover:underline"
                      >
                        Review &amp; accept the Terms
                      </Link>{' '}
                      to turn syncing on.
                    </Callout>
                  )}
                </Card>
                <Card className="p-6">
                  <SectionTitle>Sign out</SectionTitle>
                  <p className="text-[13px] text-ink-2">
                    Signing out stops syncing. The records saved on this device stay here, and are
                    yours again when you sign back in.
                  </p>
                  <Button className="mt-4" icon={<LogOut />} onClick={leave}>
                    Sign out
                  </Button>
                </Card>
              </>
            ))}

          {section === 'data' && (
            <>
              {conflicts > 0 && (
                <Card className="p-6">
                  <SectionTitle>Needs your attention</SectionTitle>
                  <p className="text-[13px] text-ink-2">
                    These records changed in two places. Nothing has been overwritten, and both
                    versions are still here.
                  </p>
                  <ul className="mt-4 flex flex-col gap-2">
                    {sync.state.conflicts.map((conflict) => (
                      <li
                        key={`${conflict.collection}:${conflict.id}`}
                        className="rounded-xl border bg-warning-weak/30 p-4 text-[13px]"
                      >
                        <div className="font-semibold capitalize">{conflict.collection}</div>
                        <div className="mt-0.5 text-ink-2">{conflict.reason}</div>
                        {conflict.collection === 'profile' ? (
                          <>
                            <ProfileConflictDiff local={conflict.local} server={conflict.server} />
                            <div className="mt-3 flex flex-wrap gap-2">
                              <Button size="sm" onClick={() => setProfileChoice('keep_mine')}>
                                Keep this device&rsquo;s
                              </Button>
                              <Button size="sm" onClick={() => setProfileChoice('take_theirs')}>
                                Use account version
                              </Button>
                            </div>
                          </>
                        ) : (
                          <div className="mt-2 grid gap-1 font-mono text-[12px] text-ink-3">
                            <span>On this device: {summarise(conflict.local)}</span>
                            <span>In your account: {summarise(conflict.server)}</span>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  {sync.state.error !== null && (
                    <Callout tone="warning" role="alert" className="mt-4">
                      {sync.state.error}
                    </Callout>
                  )}
                  <p className="mt-4 text-[12px] text-ink-3">
                    For other records, edit the one on the device you want to keep, then sync again.
                  </p>
                </Card>
              )}

              <DivergenceCard />

              <Card className="p-6">
                <div className="flex items-start gap-3">
                  <IconTile tone="success" size="lg">
                    <ShieldCheck />
                  </IconTile>
                  <div>
                    <h2 className="text-[15px] font-semibold">Local-first by design</h2>
                    <p className="mt-1 max-w-xl text-[13px] text-ink-2">
                      {accountsEnabled()
                        ? 'Your academic records and timetable are stored in this browser and are uploaded only if you sign in and choose to sync. Documents are read on this device unless you turn on Read with AI.'
                        : 'Your academic records and timetable are stored in this browser and are not uploaded. Documents are read on this device.'}{' '}
                      Clearing your browser data removes the local copy, and GradTools never asks
                      for a university password.
                    </p>
                    {accountsEnabled() && (
                      <>
                        <p className="mt-3 max-w-xl text-[13px] text-ink-2">
                          Other users cannot read your synced records, but the people who administer
                          the GradTools database can technically access them. The{' '}
                          <Link
                            to="/privacy"
                            className="font-medium text-accent-ink underline-offset-4 hover:underline"
                          >
                            Privacy Policy
                          </Link>{' '}
                          has the details.
                        </p>
                        {/*
                      SAID PLAINLY, BECAUSE IT IS NOT OBVIOUS.
                      The weekly timetable syncs; per-class attendance and
                      date-specific changes do not, in this version. A student
                      who marks a class on their phone and then opens their
                      laptop should not have to discover that for themselves.
                    */}
                        <p className="mt-3 max-w-xl text-[13px] text-ink-2">
                          Per-class attendance history and date-specific timetable changes —
                          cancellations, replacements and one-off classes — stay on this device.
                          Your weekly timetable and your attendance totals sync as they always have.
                          Syncing the per-class record is a later piece of work.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </Card>
              <LocalBackupCard />
              {identity !== null ? (
                <>
                  <Card className="p-6">
                    <SectionTitle>Your data</SectionTitle>
                    <p className="text-[13px] text-ink-2">
                      Your profile and synced records from GradTools&rsquo; servers, as a JSON file.
                      It does not include support reports, notices, your Terms acceptance or your
                      sign-in details. Per-class attendance stays on this device; the backup above
                      covers it.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        icon={<Download />}
                        loading={busy}
                        onClick={() => {
                          setBusy(true);
                          void sync
                            .exportData()
                            .then((ok) => {
                              setMessage(ok ? null : 'Could not build your export. Try again.');
                              if (ok) toast('Export downloaded', { tone: 'success' });
                            })
                            .finally(() => setBusy(false));
                        }}
                      >
                        Download my data
                      </Button>
                    </div>
                    {message !== null && (
                      <Callout tone="warning" role="alert" className="mt-4">
                        {message}
                      </Callout>
                    )}
                  </Card>
                  <Card className="relative overflow-hidden p-6">
                    {/*
                      The danger edge is a FILLED span, as AnnouncementCard's "For you"
                      edge: a `border-danger/*` colour renders as the neutral hairline
                      (index.css neutralises coloured borders by design). Decorative;
                      the title and the button say it in words.
                    */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 w-0.5 bg-danger"
                    />
                    <SectionTitle>Delete account</SectionTitle>
                    <p className="text-[13px] text-ink-2">
                      Deleting your account removes your profile, semesters, subjects, results,
                      attendance, timetable and backlogs from GradTools&rsquo; servers. This cannot
                      be undone.
                    </p>
                    <p className="mt-2 text-[12px] text-ink-3">
                      The copy on this device is not deleted by this. Clear it separately if you
                      want it gone.
                    </p>
                    <Button
                      variant="destructive"
                      className="mt-4"
                      icon={<Trash2 />}
                      onClick={() => {
                        setDeleteError(null);
                        setConfirmingDelete(true);
                      }}
                    >
                      Delete my account
                    </Button>
                  </Card>
                </>
              ) : (
                <Card className="p-6">
                  <SectionTitle>Your data</SectionTitle>
                  <p className="text-[13px] text-ink-2">
                    {accountsEnabled()
                      ? 'Without an account, your academic records stay on this device. Clearing your browser’s site data removes them, so save a backup file above, or sign in to keep a synced copy.'
                      : 'Your academic records are only on this device. Clearing your browser’s site data, or losing the device, removes them, so save a backup file above and keep it somewhere safe. The same file moves your records to another device.'}
                  </p>
                </Card>
              )}
            </>
          )}

          {section === 'about' && (
            <Card className="p-6">
              <div className="flex items-center gap-3">
                <GradToolsLogo size={40} />
                <div>
                  <h2 className="text-[16px] font-semibold">GradTools</h2>
                  <div className="font-mono text-[12px] text-ink-3">VTU 2022 scheme catalogue</div>
                </div>
              </div>
              <p className="mt-4 max-w-xl text-[13px] leading-relaxed text-ink-2">
                A personal academic workspace: results, SGPA and CGPA, attendance, the timetable and
                the documents they come from, in one calm, local-first place. An independent student
                project, not affiliated with VTU.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Badge>Catalogue: 2022 scheme</Badge>
                <Badge>Local-first</Badge>
                <Badge>No account required</Badge>
              </div>
            </Card>
          )}
          {section === 'about' && <SupportNote />}
        </div>
      </div>

      <ConfirmDialog
        open={profileChoice !== null}
        onOpenChange={(open) => {
          if (!open) setProfileChoice(null);
        }}
        busy={resolving}
        pendingStatus="Saving your choice…"
        title={
          profileChoice === 'keep_mine'
            ? "Keep this device's profile?"
            : 'Use the profile from your account?'
        }
        description={
          profileChoice === 'keep_mine'
            ? 'Your account gets the profile on this device. The other version is replaced.'
            : "This device takes your account's profile. This device's version is replaced."
        }
        confirmLabel={profileChoice === 'keep_mine' ? 'Keep this device’s' : 'Use account version'}
        onConfirm={() => {
          if (profileChoice === null) return;
          setResolving(true);
          void sync.resolveProfileConflict(profileChoice).finally(() => {
            setResolving(false);
            setProfileChoice(null);
          });
        }}
      />

      <ConfirmDialog
        open={confirmingDelete}
        onOpenChange={(open) => {
          if (!open) setDeleteError(null);
          setConfirmingDelete(open);
        }}
        destructive
        busy={deleting}
        error={deleteError}
        pendingStatus="Deleting account…"
        title="Delete your account permanently?"
        description="Your synced records and support history are removed from GradTools' servers. The copy on this device stays. This cannot be undone."
        confirmLabel="Delete my account permanently"
        onConfirm={() => {
          setDeleting(true);
          setDeleteError(null);
          void sync
            .deleteAccount()
            // A thrown request (offline) must not leave the dialog stuck busy.
            .catch(() => ({
              error: 'Could not reach GradTools to delete your account. Try again.',
            }))
            .then(async (result) => {
              // A failure stays in the dialog, open, so the person can retry or cancel.
              if (result.error !== null) {
                setDeleting(false);
                setDeleteError(result.error);
                return;
              }
              toast('Account deleted', { tone: 'neutral' });
              /*
               * Sign out BEFORE closing. Signing out removes the card that opened
               * this dialog; closing first returned focus to its button, which
               * then vanished and left focus on <body>. Closed after, the dialog
               * finds its trigger gone and focus falls back to <main>.
               */
              try {
                await signOut();
              } finally {
                setDeleting(false);
                setConfirmingDelete(false);
              }
            });
        }}
      />
    </div>
  );
}
