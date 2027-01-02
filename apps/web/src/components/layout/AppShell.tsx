/**
 * The application shell — the design's sidebar, top bar, bottom bar and
 * "More" sheet.
 *
 *   ≥1024   collapsible sidebar (256 ↔ 76) + sticky top bar
 *   <768    top bar with brand; a full-width tab bar (four tabs and More,
 *           which opens a draggable sheet of every destination). Home and
 *           Timetable also float a Mark-today button just above it.
 *
 * Route changes move focus to <main> (so a screen reader starts at the new
 * page), replay the design's rise-in, and reset the scroll position.
 */

import { Bell, CalendarCheck2, Menu, PanelLeft, PanelLeftClose, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GradToolsLogo } from '../../brand/GradToolsLogo.js';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { CATEGORY_LABEL } from '../../features/announcements/AnnouncementCard.js';
import { onNoticeTapped, postNewNotices } from '../../lib/system-notifications.js';
import { useAnnouncements, useNotifications } from '../../hooks/useAnnouncements.js';
import { useProfile } from '../../hooks/useCollection.js';
import { useSmoothScroll } from '../../hooks/useSmoothScroll.js';
import { useTheme } from '../../hooks/useTheme.js';
import { cn } from '../../lib/cn.js';
import { APPEARANCES } from '../../lib/theme.js';
import { CommandMenuProvider, MODIFIER_KEY, useOpenCommand } from '../navigation/CommandMenu.js';
import { ThemeToggle } from '../navigation/ThemeToggle.js';
import { IconButton } from '../ui/button.js';
import { Toaster } from '../ui/feedback.js';
import { Kbd } from '../ui/kbd.js';
import { Avatar, initialsOf } from '../ui/page.js';
import { Segmented } from '../ui/segmented.js';
import { BottomSheet } from '../ui/sheet.js';
import { TooltipProvider } from '../ui/tooltip.js';
import { DESTINATIONS, MOBILE_TABS, NAV_GROUPS, groupLabel, isActive } from './nav.js';
import { useKeyboardOpen, useRevealFocusedField } from '../../lib/viewport.js';
import { useAndroidBack } from '../../lib/android-back.js';
import { QuickMarkSheet } from '../../features/attendance/QuickMarkSheet.js';
import { AuthUnreachable } from '../../features/auth/AuthUnreachable.js';

const COLLAPSE_KEY = 'gradtools:v1:sidebar';

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

export function AppShell({
  children,
  footer,
}: {
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}) {
  return (
    <TooltipProvider delayDuration={200}>
      <CommandMenuProvider>
        <Shell footer={footer}>{children}</Shell>
        <Toaster />
      </CommandMenuProvider>
    </TooltipProvider>
  );
}

function Shell({
  children,
  footer,
}: {
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}) {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const smooth = useSmoothScroll(mainRef);
  const firstRender = useRef(true);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [moreOpen, setMoreOpen] = useState(false);
  const [markOpen, setMarkOpen] = useState(false);
  /*
   * Edge to edge: the status bar is clear while the page is at its top, and
   * frosts only once content scrolls under the clock (styles: "Status bar").
   * One passive listener; the attribute flips only when the answer changes.
   */
  useEffect(() => {
    const main = mainRef.current;
    if (main === null) return;
    const root = document.documentElement;
    const onScroll = (): void => {
      const scrolled = main.scrollTop > 4;
      if (scrolled !== root.hasAttribute('data-scrolled')) {
        root.toggleAttribute('data-scrolled', scrolled);
      }
    };
    onScroll();
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      main.removeEventListener('scroll', onScroll);
      root.removeAttribute('data-scrolled');
    };
  }, []);

  /*
   * The background holds still from the first touch until just after the last
   * scroll, so the phone's graphics time goes to what the finger is moving.
   */
  useEffect(() => {
    const root = document.documentElement;
    let timer = 0;
    const hold = (): void => {
      window.clearTimeout(timer);
      if (!root.hasAttribute('data-scrolling')) root.setAttribute('data-scrolling', '');
      timer = window.setTimeout(() => root.removeAttribute('data-scrolling'), 600);
    };
    const options = { passive: true, capture: true };
    document.addEventListener('touchstart', hold, options);
    document.addEventListener('scroll', hold, options);
    return () => {
      document.removeEventListener('touchstart', hold, options);
      document.removeEventListener('scroll', hold, options);
      window.clearTimeout(timer);
      root.removeAttribute('data-scrolling');
    };
  }, []);

  /* Android Back: close the top overlay, then go back, then exit (lib/android-back). */
  useAndroidBack();
  /* Keep the focused field and its message above the keyboard (lib/viewport). */
  useRevealFocusedField();

  const { items: announcements, snapshotAt, loading: feedLoading } = useAnnouncements();
  const { unread, notifications } = useNotifications(announcements);
  const { profile } = useProfile();
  const name = profile?.displayName?.trim() || null;
  const initials = initialsOf(name);
  const navigate = useNavigate();

  /* The student's own unmuted, unread, recent notices from the live feed become
     Android notifications, once per version (lib/system-notifications). */
  useEffect(() => {
    /* Only once the feed has answered: a baseline taken mid-load would be empty. */
    if (feedLoading) return;
    const fresh = notifications
      .filter((notification) => notification.state === 'unread')
      .map((notification) => notification.announcement);
    void postNewNotices(
      fresh,
      (notice) => CATEGORY_LABEL[notice.category],
      snapshotAt !== null,
    ).catch(() => 0);
  }, [notifications, snapshotAt, feedLoading]);
  useEffect(() => onNoticeTapped((route) => navigate(route)), [navigate]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    /* Stops a glide still running, so it cannot pull the new page down. */
    smooth.current?.scrollTo(0, { immediate: true, force: true });
    mainRef.current?.scrollTo?.({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
    setMoreOpen(false);
    setMarkOpen(false);
  }, [location.pathname, smooth]);

  const toggleCollapsed = (): void => {
    setCollapsed((value) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, value ? 'expanded' : 'collapsed');
      } catch {
        /* A preference that cannot persist still applies for this session. */
      }
      return !value;
    });
  };

  return (
    <div className="gt-shell flex h-full pr-[var(--gt-safe-right)] pl-[var(--gt-safe-left)] text-ink">
      <a
        href="#gt-main"
        className="sr-only z-[100] rounded-lg bg-raised px-3 py-2 text-sm font-medium shadow-e2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>

      <Sidebar
        collapsed={collapsed}
        unread={unread}
        name={name}
        initials={initials}
        usn={profile?.usn ?? null}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/*
          The status bar gets an untinted blur and nothing else: the fluid runs
          edge to edge under the clock, and text scrolling up is frosted there. It is the only fixed chrome
          at the top of a phone.
        */}
        <div
          aria-hidden="true"
          className="gt-statusbar-scrim pointer-events-none fixed inset-x-0 top-0 z-30 h-[var(--gt-safe-top)] md:hidden"
        />
        <main
          id="gt-main"
          ref={mainRef}
          tabIndex={-1}
          className="flex-1 overflow-y-auto pb-[calc(var(--gt-safe-bottom)+8.5rem)] outline-none scroll-quiet md:pb-[var(--gt-safe-bottom)]"
        >
          <TopBar
            collapsed={collapsed}
            onToggleCollapse={toggleCollapsed}
            unread={unread}
            initials={initials}
          />
          <div
            key={location.pathname}
            className="mx-auto w-full max-w-[1180px] animate-rise px-4 py-6 max-[359px]:px-3 sm:px-6 sm:py-8 lg:px-10"
          >
            {/* Signed in but offline: say so on every screen, not only on Account. */}
            {location.pathname !== '/account' && location.pathname !== '/sign-in' && (
              <AuthUnreachable show={['offline']} className="mb-6" />
            )}
            {children}
            {footer}
          </div>
        </main>
      </div>

      <MobileBottomNav
        onMore={() => setMoreOpen(true)}
        moreOpen={moreOpen}
        onMark={() => setMarkOpen(true)}
        markOpen={markOpen}
        unread={unread}
      />
      <MobileNavSheet
        open={moreOpen}
        onOpenChange={setMoreOpen}
        onMark={() => setMarkOpen(true)}
        unread={unread}
      />
      <QuickMarkSheet open={markOpen} onOpenChange={setMarkOpen} />
    </div>
  );
}

/* ---------------------------------------------------------------- Sidebar */

function Brand({ collapsed }: { readonly collapsed: boolean }) {
  return (
    <Link
      to="/"
      className={cn(
        'flex h-16 shrink-0 items-center justify-center gap-2.5 rounded-lg px-0',
        !collapsed && 'lg:justify-start lg:px-5',
      )}
    >
      <GradToolsLogo />
      <span className="sr-only">GradTools home</span>
      {!collapsed && (
        <span aria-hidden="true" className="hidden leading-tight lg:block">
          <span className="block text-title font-semibold tracking-[-0.01em]">GradTools</span>
          <span className="block font-mono text-caption text-ink-3">VTU 2022 scheme</span>
        </span>
      )}
    </Link>
  );
}

function Sidebar({
  collapsed,
  unread,
  name,
  initials,
  usn,
}: {
  readonly collapsed: boolean;
  readonly unread: number;
  readonly name: string | null;
  readonly initials: string;
  readonly usn: string | null;
}) {
  const { pathname } = useLocation();
  return (
    <aside
      id="gt-sidebar"
      aria-label="Sections"
      className={cn(
        /*
         * THREE STATES, NOT TWO.
         *
         * This was `lg:flex`, so every tablet from 600 to 1023 fell through to
         * the phone bottom bar and had no sidebar at all — a tablet served a
         * failed desktop breakpoint. From `md` it is a 104px rail carrying all
         * twelve destinations with visible labels; at `lg` it becomes the full
         * sidebar, or the same rail when the student collapses it.
         */
        /*
         * A floating glass panel, inset from the window like the phone's tab
         * capsule (the approved design's navigation layer). Content never sits
         * under it, so glass never stacks on glass. The inset is measured from
         * the system bars, not the screen edge: on a phone in landscape the
         * status bar would otherwise draw over the top of the panel
         * (device test 2026-11-05, defect 5). The left inset is already
         * applied by the shell.
         */
        'gt-float relative mt-[calc(0.75rem+var(--gt-safe-top))] mb-[calc(0.75rem+var(--gt-safe-bottom))] ml-3 hidden shrink-0 flex-col overflow-hidden rounded-[1.75rem] transition-[width] duration-300 ease-[var(--ease-out-quint)] md:flex',
        'w-[104px]',
        !collapsed && 'lg:w-[256px]',
      )}
    >
      <Brand collapsed={collapsed} />

      <nav
        aria-label="Destinations"
        className={cn(
          'relative flex-1 overflow-y-auto px-1 pb-4 scroll-quiet',
          !collapsed && 'lg:px-3',
        )}
      >
        {NAV_GROUPS.map((group, at) => (
          <div
            key={group}
            className={cn(
              'mb-5',
              /* A heading costs ~60px of a rail 736px tall at landscape tablet. */
              at > 0 && 'border-t border-line pt-4 lg:border-0 lg:pt-0',
            )}
          >
            <span className={cn('sr-only', !collapsed && 'lg:not-sr-only')}>
              <span
                className={cn(
                  'mb-1.5 hidden px-3 font-mono text-caption  text-ink-3',
                  !collapsed && 'lg:block',
                )}
              >
                {groupLabel(group)}
              </span>
            </span>
            <ul className="flex flex-col gap-0.5">
              {DESTINATIONS.filter((destination) => destination.group === group).map((item) => {
                const active = isActive(item.to, pathname);
                const Icon = item.icon;
                const badge = item.to === '/notifications' && unread > 0 ? unread : null;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      aria-current={active ? 'page' : undefined}
                      aria-label={
                        badge === null ? undefined : `${item.label}, ${String(badge)} unread`
                      }
                      className={cn(
                        /*
                         * The rail borrows the bottom bar's proportions — a
                         * 21px icon over an 11px label in a 56px target — so a
                         * tablet reads the destination without hovering. The
                         * `title` attribute this used to rely on is gone: a
                         * hover tooltip is unreachable on a touchscreen.
                         */
                        'group relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-0.5 text-caption font-medium transition-colors duration-150',
                        !collapsed &&
                          'lg:h-10 lg:min-h-0 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-sm',
                        active
                          ? 'bg-accent-weak text-accent-ink'
                          : 'text-ink-2 hover:bg-sunken hover:text-ink',
                      )}
                    >
                      <Icon
                        aria-hidden="true"
                        className={cn(
                          'size-[21px] shrink-0',
                          !collapsed && 'lg:size-[18px]',
                          active ? 'text-accent-ink' : 'text-ink-3 group-hover:text-ink-2',
                        )}
                      />
                      {/*
                        ONE label, the full one, at every width.
                        Rendering `short` and `label` as two CSS-switched spans
                        made the accessible name the concatenation of both
                        ("AlertsNotifications"), and naming the link `label`
                        while showing `short` would break WCAG 2.5.3 — a
                        visible label must appear in the accessible name.
                        `Exam timetable`, the longest, is 14 characters and
                        fits the 104px rail at 12px, so the rail simply uses it.
                      */}
                      <span className="max-w-full truncate">{item.label}</span>
                      {/*
                        The count needs a row to sit at the end of, so it is
                        the wide sidebar's form; the rail and the collapsed
                        sidebar carry a dot instead. `aria-label` above states
                        the number in every state.
                      */}
                      {!collapsed && badge !== null && (
                        <span className="tnum ml-auto hidden text-caption font-semibold text-accent-ink lg:inline">
                          {badge > 99 ? '99+' : badge}
                        </span>
                      )}
                      {badge !== null && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'absolute top-1.5 right-2 size-1.5 rounded-full bg-danger',
                            !collapsed && 'lg:hidden',
                          )}
                        />
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <NavLink
        to="/profile"
        title={collapsed ? (name ?? 'Your profile') : undefined}
        className={cn(
          'flex items-center justify-center gap-3 border-t border-line py-3 text-left transition-colors hover:bg-sunken',
          !collapsed && 'lg:justify-start lg:px-4',
        )}
      >
        <Avatar initials={initials} />
        {collapsed ? (
          <span className="sr-only">{name ?? 'Your profile'}</span>
        ) : (
          <span className="min-w-0 max-lg:sr-only">
            <span className="block truncate text-label font-medium">{name ?? 'Your profile'}</span>
            <span className="block truncate font-mono text-caption text-ink-3">
              {usn !== null && usn !== '' ? usn : 'Add your details'}
            </span>
          </span>
        )}
      </NavLink>
    </aside>
  );
}

/* ----------------------------------------------------------------- TopBar */

function TopBar({
  collapsed,
  onToggleCollapse,
  unread,
  initials,
}: {
  readonly collapsed: boolean;
  readonly onToggleCollapse: () => void;
  readonly unread: number;
  readonly initials: string;
}) {
  const openCommand = useOpenCommand();
  return (
    /*
     * NO BAR. On a phone the old full-width panel read as one grey slab and
     * cost 64px of every screen. The page now runs to the display edges and
     * each control floats on it as its own bubble (`.gt-bubble`). Nothing
     * scrolls underneath — <main> is the scroll container — so no backdrop is
     * needed. The safe-area top still pads the row: the app draws behind the
     * status bar, and the controls must not.
     */
    /*
     * The controls live INSIDE the scroll area. As a separate row above it,
     * content was cut off at a hard line under the controls — and that line
     * read as a bar however transparent the row was. On a phone they now
     * scroll away with the page; from `md` they stay pinned on the page colour,
     * where a desktop expects search to be.
     */
    <header className="gt-topbar isolate z-20 flex h-[calc(3.5rem+var(--gt-safe-top))] items-center gap-2 px-4 pt-[var(--gt-safe-top)] sm:px-6 md:sticky md:top-0">
      <IconButton
        label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!collapsed}
        aria-controls="gt-sidebar"
        onClick={onToggleCollapse}
        className="hidden lg:inline-grid"
      >
        {collapsed ? <PanelLeft /> : <PanelLeftClose />}
      </IconButton>

      <Link
        to="/"
        className="gt-hit flex items-center gap-2.5 rounded-full pr-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:hidden"
      >
        <GradToolsLogo size={36} round />
        <span className="sr-only">GradTools home</span>
        <span
          aria-hidden="true"
          className="hidden text-[17px] font-semibold tracking-[-0.01em] min-[380px]:inline"
        >
          GradTools
        </span>
      </Link>

      <button
        type="button"
        onClick={openCommand}
        aria-keyshortcuts="Control+K Meta+K"
        className="gt-glass group ml-auto hidden h-9.5 w-full max-w-sm items-center gap-2.5 rounded-lg px-3 text-sm text-ink-3 transition-colors sm:flex lg:ml-0"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">Search</span>
        <span className="ml-auto flex items-center gap-1" aria-hidden="true">
          <Kbd>{MODIFIER_KEY}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      <div className="ml-auto flex items-center gap-2">
        <IconButton label="Search" onClick={openCommand} bubble className="sm:hidden">
          <Search />
        </IconButton>
        <ThemeToggle bubble />
        <div className="relative">
          <IconButton
            asChild
            bubble
            label={unread > 0 ? `Notifications, ${String(unread)} unread` : 'Notifications'}
          >
            <Link to="/notifications">
              <Bell aria-hidden="true" />
            </Link>
          </IconButton>
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="tnum pointer-events-none absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-caption font-semibold text-canvas"
            >
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </div>
        <Link
          to="/profile"
          className="gt-hit rounded-full ring-offset-2 ring-offset-canvas focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Avatar initials={initials} size={36} />
          <span className="sr-only">Open profile</span>
        </Link>
      </div>
    </header>
  );
}

/* ------------------------------------------------------ Mobile navigation */

function MobileBottomNav({
  onMore,
  moreOpen,
  onMark,
  markOpen,
  unread,
}: {
  readonly onMore: () => void;
  readonly moreOpen: boolean;
  readonly onMark: () => void;
  readonly markOpen: boolean;
  readonly unread: number;
}) {
  const { pathname } = useLocation();
  /*
   * Out of the way while a keyboard is up: it rode on top of the keyboard and
   * covered the field being typed in. Hidden, not unmounted — nothing below
   * it re-renders and the page keeps its scroll position.
   */
  const keyboardOpen = useKeyboardOpen();
  return (
    <>
      {/* The day's one repeated job, one tap away on the two screens it starts from. */}
      {MARK_FROM.has(pathname) && (
        <button
          type="button"
          onClick={onMark}
          hidden={keyboardOpen}
          aria-haspopup="dialog"
          aria-expanded={markOpen}
          aria-label="Mark today’s classes"
          className="gt-orb gt-above-tabbar fixed right-[max(1rem,var(--gt-safe-right))] z-40 inline-flex h-12 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-[scale] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas focus-visible:outline-none active:scale-[0.96] md:hidden"
        >
          <CalendarCheck2 className="size-5" aria-hidden="true" />
          Mark today
        </button>
      )}
      {/*
       * Pinned edge to edge, its fill running under the gesture bar. Every tab
       * is a fifth of the screen wide and 56px tall, labelled in full.
       */}
      <nav
        aria-label="Main"
        data-bottom-bar
        hidden={keyboardOpen}
        className="gt-bar fixed inset-x-0 bottom-0 z-40 border-t border-line pr-[var(--gt-safe-right)] pb-[var(--gt-safe-bottom)] pl-[var(--gt-safe-left)] md:hidden"
      >
        <div className="grid h-16 grid-cols-5 p-1">
          {MOBILE_TABS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.to, pathname);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                aria-current={active ? 'page' : undefined}
                /* The sidebar's own pill: colour alone must not say "you are here". */
                className={cn(TAB, active ? 'bg-accent-weak text-accent-ink' : 'text-ink-2')}
              >
                <Icon className="size-[22px] shrink-0" aria-hidden="true" />
                <span className="max-w-full truncate">{item.short}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={onMore}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            aria-label={unread > 0 ? `More, ${String(unread)} unread notifications` : 'More'}
            className={cn(TAB, 'relative text-ink-2')}
          >
            <Menu className="size-[22px] shrink-0" aria-hidden="true" />
            <span aria-hidden="true">More</span>
            {unread > 0 && (
              <span
                aria-hidden="true"
                className="tnum absolute top-1 right-[calc(50%-22px)] min-w-4 rounded-full bg-danger px-1 text-caption leading-4 font-semibold text-on-accent"
              >
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </button>
        </div>
      </nav>
    </>
  );
}

const TAB =
  'flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl text-caption font-medium tracking-[-0.01em] transition-[color,background-color,scale] active:scale-[0.96]';

/** Attendance has its own marking, so the floating button would only cover it. */
const MARK_FROM: ReadonlySet<string> = new Set(['/', '/timetable']);

const APPEARANCE_LABEL = { light: 'Light', dark: 'Dark', system: 'System' } as const;

const IMPORT_PATH = '/import';
const IMPORT_DESTINATION = DESTINATIONS.find((one) => one.to === IMPORT_PATH);

function MobileNavSheet({
  open,
  onOpenChange,
  onMark,
  unread,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onMark: () => void;
  readonly unread: number;
}) {
  const { pathname } = useLocation();
  const { preference, setAppearance } = useTheme();
  const openCommand = useOpenCommand();
  const close = (): void => onOpenChange(false);
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title="Go to" className="md:hidden">
      {/*
        EVERYTHING IN ONE LOOK. As one column of rows this sheet was taller
        than the phone, so finding Themes meant scrolling a list. Three tiles
        across, the same groups and order (nav.ts) fit without scrolling.
        Search leads: it also finds courses, semesters and actions.
      */}
      <button
        type="button"
        onClick={() => {
          close();
          openCommand();
        }}
        className="gt-inset flex min-h-12 w-full items-center gap-3 rounded-xl border border-line px-3.5 text-left text-sm text-ink-2"
      >
        <Search className="size-5 shrink-0" aria-hidden="true" />
        Search pages, courses and actions
      </button>
      <nav aria-label="All destinations" className="mt-3 flex flex-col gap-3">
        <div className="grid grid-flow-col auto-cols-fr gap-2">
          {IMPORT_DESTINATION !== undefined && (
            <NavLink
              to={IMPORT_DESTINATION.to}
              onClick={close}
              aria-current={isActive(IMPORT_PATH, pathname) ? 'page' : undefined}
              className={SHEET_ACTION}
            >
              <IMPORT_DESTINATION.icon className="size-5 shrink-0" aria-hidden="true" />
              {IMPORT_DESTINATION.label}
            </NavLink>
          )}
          <button
            type="button"
            onClick={() => {
              close();
              onMark();
            }}
            className={SHEET_ACTION}
          >
            <CalendarCheck2 className="size-5 shrink-0" aria-hidden="true" />
            Mark today
          </button>
        </div>
        {NAV_GROUPS.map((group) => (
          <section key={group} aria-labelledby={`sheet-${group}`}>
            <h3 id={`sheet-${group}`} className="mb-1 px-1 text-caption font-medium text-ink-3">
              {groupLabel(group)}
            </h3>
            <ul className="grid grid-cols-3 gap-1">
              {DESTINATIONS.filter(
                (destination) => destination.group === group && destination.to !== IMPORT_PATH,
              ).map((item) => (
                <li key={item.to}>
                  <SheetTile
                    item={item}
                    active={isActive(item.to, pathname)}
                    count={item.to === '/notifications' && unread > 0 ? unread : null}
                    onNavigate={close}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>

      <h3 id="sheet-appearance" className="mt-3 mb-1.5 px-1 text-caption font-medium text-ink-3">
        Appearance
      </h3>
      {/* One choice of three: a radio group (arrow keys move between them). */}
      <Segmented
        label="Appearance"
        value={preference.appearance}
        onChange={setAppearance}
        options={APPEARANCES.map((option) => ({ value: option, label: APPEARANCE_LABEL[option] }))}
        className="grid w-full grid-cols-3 rounded-full bg-sunken"
        itemClassName="min-h-11 rounded-full"
      />
    </BottomSheet>
  );
}

const SHEET_ACTION =
  'flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent-weak px-3 text-sm font-semibold text-accent-ink transition-[scale] active:scale-[0.97]';

/** One destination in the More sheet: icon over name, never a bordered pill. */
function SheetTile({
  item,
  active,
  count,
  onNavigate,
}: {
  readonly item: (typeof DESTINATIONS)[number];
  readonly active: boolean;
  readonly count: number | null;
  readonly onNavigate: () => void;
}) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center text-[13px] leading-tight font-medium transition-[background-color,scale] active:scale-[0.97]',
        active ? 'bg-accent-weak text-accent-ink' : 'text-ink hover:bg-sunken',
      )}
    >
      <Icon
        className={cn('size-[22px] shrink-0', active ? 'text-accent-ink' : 'text-ink-2')}
        aria-hidden="true"
      />
      <span className="max-w-full">{item.label}</span>
      {count !== null && (
        <span className="tnum absolute top-1 right-[calc(50%-26px)] min-w-4 rounded-full bg-danger px-1 text-caption leading-4 font-semibold text-on-accent">
          {count > 9 ? '9+' : count}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </NavLink>
  );
}

/** The product disclaimer at the foot of every page. */
export function Disclaimer({ children }: { readonly children: ReactNode }) {
  return (
    <p className="mt-12 border-t border-line pt-5 text-caption leading-relaxed text-ink-3">
      {children}
    </p>
  );
}
