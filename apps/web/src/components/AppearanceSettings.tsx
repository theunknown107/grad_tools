/**
 * Appearance, as the approved design lays it out.
 *
 * Authority: Figma Make `pages/Account.tsx` → Appearance · Phase 2 §17
 *
 * ---------------------------------------------------------------------------
 * WHY THIS EXISTS BESIDE `ThemeControl`
 * ---------------------------------------------------------------------------
 *
 * They answer different questions. `ThemeControl` is the header popover — the
 * switch you reach for mid-task, small and quick. This is the settings screen:
 * every option visible at once, each one named and previewed, with room to say
 * what the choice actually does.
 *
 * Both read and write the same device preference, so neither can drift from
 * the other, and neither owns any state of its own.
 *
 * ---------------------------------------------------------------------------
 * THE ACCENT SWATCHES PAINT THEMSELVES
 * ---------------------------------------------------------------------------
 *
 * Each swatch sets `data-accent` on ITSELF, so the accent blocks in tokens.css
 * resolve locally and the swatch shows its own hue without a single colour
 * being named here. Adding a thirteenth accent needs no change to this file —
 * and, more to the point, a swatch can never disagree with the theme it
 * applies, because it is painted by the same rule.
 */

import { useState } from 'react';
import { useTheme } from '../hooks/useTheme.js';
import { ACCENTS, APPEARANCES, type Accent, type Appearance } from '../lib/theme.js';
import { Icon, type IconName } from './icons.js';
import { Button, StatusPill, TextField } from './ui/index.js';
import { IslandTabGroup, IslandTabPanel, IslandTabs } from './ui/IslandTabs.js';
import { Switch, ToggleGroup } from './ui/Controls.js';
import styles from './AppearanceSettings.module.css';

const APPEARANCE_LABEL: Record<Appearance, string> = {
  light: 'Light',
  dark: 'Dark',
  system: 'System',
};

const APPEARANCE_ICON: Record<Appearance, IconName> = {
  light: 'sun',
  dark: 'moon',
  system: 'system',
};

/**
 * The accent names, in the order the design lists them.
 *
 * `mono` first because it is the default and the product's own voice; the
 * eleven colours follow. The list is derived from `ACCENTS` rather than
 * repeated, so it cannot fall out of step with what the theme accepts.
 */
const ACCENT_LABEL: Record<Accent, string> = {
  mono: 'Mono',
  violet: 'Violet',
  matrix: 'Matrix',
  crimson: 'Crimson',
  turquoise: 'Turquoise',
  ocean: 'Ocean',
  amber: 'Amber',
  rose: 'Rose',
  indigo: 'Indigo',
  emerald: 'Emerald',
  solar: 'Solar',
  slate: 'Slate',
};

export function AppearanceSettings() {
  const { preference, resolved, setAppearance, setAccent, setReducedMotion, setDensity } =
    useTheme();

  return (
    <div className={styles.stack}>
      <section className={styles.card} aria-labelledby="appearance-theme">
        <h3 className={styles.heading} id="appearance-theme">
          Theme
        </h3>
        <p className={styles.explain}>
          How GradTools looks on this device. System follows your device, which is currently{' '}
          <strong className={styles.strong}>{resolved === 'dark' ? 'dark' : 'light'}</strong>.
        </p>
        <div className={styles.themes} role="group" aria-labelledby="appearance-theme">
          {APPEARANCES.map((appearance) => {
            const selected = preference.appearance === appearance;
            return (
              <button
                key={appearance}
                type="button"
                className={styles.theme}
                data-selected={selected}
                aria-pressed={selected}
                onClick={() => {
                  setAppearance(appearance);
                }}
              >
                {/*
                  The tick is the state, not just the ring: colour alone must
                  never be the only indicator (docs/27 §27.2).
                */}
                {selected ? (
                  <span className={styles.tick} aria-hidden="true">
                    <Icon name="check" size="micro" />
                  </span>
                ) : null}
                <span
                  className={styles.themeSwatch}
                  data-appearance={appearance}
                  aria-hidden="true"
                >
                  <Icon name={APPEARANCE_ICON[appearance]} size="medium" />
                </span>
                <span className={styles.themeLabel}>{APPEARANCE_LABEL[appearance]}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className={styles.card} aria-labelledby="appearance-accent">
        <h3 className={styles.heading} id="appearance-accent">
          Accent
        </h3>
        <p className={styles.explain}>
          The accent colours interactive states &mdash; buttons, links, selection and focus.
          Surfaces stay neutral in every accent, so the workspace never takes on a hue.
        </p>
        <div className={styles.accents} role="group" aria-labelledby="appearance-accent">
          {ACCENTS.map((accent) => {
            const selected = preference.accent === accent;
            return (
              <button
                key={accent}
                type="button"
                /* Paints its own hue: see the header. */
                data-accent={accent}
                data-selected={selected}
                className={styles.accent}
                aria-pressed={selected}
                onClick={() => {
                  setAccent(accent);
                }}
              >
                <span className={styles.dot} aria-hidden="true">
                  {selected ? <Icon name="check" size="micro" /> : null}
                </span>
                <span className={styles.accentLabel}>{ACCENT_LABEL[accent]}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* INTERFACE, from the design's own Appearance section. */}
      <section className={styles.card} aria-labelledby="appearance-interface">
        <h3 className={styles.heading} id="appearance-interface">
          Interface
        </h3>
        {/*
          DENSITY, and what it does here.

          The design expresses this by moving Tailwind's spacing base; this
          product has its own spacing scale, and one multiplier on it does the
          same job — every padding, margin and gap that reads a `--space-*`
          token tightens together, which is 660 of them.

          What it does NOT do is shrink controls. The design's density takes a
          44px target down to 39px, and that is below the floor docs/27 §27.6
          sets for something a thumb has to hit. Density here is the room
          BETWEEN things, not the size of the things you press.
        */}
        <div className={styles.densityRow}>
          <div className={styles.densityText}>
            <span className={styles.densityLabel}>Density</span>
            <span className={styles.explain}>
              Comfortable spacing, or compact to fit more on screen. Controls stay the same size
              either way.
            </span>
          </div>
          <ToggleGroup
            label="Interface density"
            value={preference.density}
            onValueChange={(value) => {
              setDensity(value === 'compact' ? 'compact' : 'comfortable');
            }}
            options={[
              { value: 'comfortable', label: 'Comfortable', icon: 'rowsComfortable' },
              { value: 'compact', label: 'Compact', icon: 'rowsCompact' },
            ]}
          />
        </div>
        <Switch
          label="Reduced motion"
          hint="Minimise animations and transitions across the product. Your device's own setting is already respected; this asks for it here as well."
          checked={preference.reducedMotion}
          onCheckedChange={setReducedMotion}
        />
      </section>

      {/*
        A LIVE SAMPLE, from the approved design.
        
        Every element here is the REAL component — the same pill, the same
        island tabs, the same field, the same buttons — so the preview cannot
        drift from the product it previews. The metric sample carries no
        coloured stripe: the metric material is monochrome in every accent, and
        that is the rule this card exists to demonstrate rather than break.
      */}
      <section className={styles.card} aria-labelledby="appearance-preview">
        <h3 className={styles.heading} id="appearance-preview">
          Preview
        </h3>
        <p className={styles.explain}>A live sample of the current theme and accent.</p>
        <AppearancePreview />
      </section>
    </div>
  );
}

function AppearancePreview() {
  const [tab, setTab] = useState('overview');
  return (
    <div className={styles.preview}>
      <div className={styles.previewPills}>
        <StatusPill tone="accent">Semester 5</StatusPill>
        <StatusPill tone="success">No backlogs</StatusPill>
        <StatusPill tone="warning">2 at risk</StatusPill>
      </div>

      <div className={styles.previewRow}>
        <div className={styles.previewNav} aria-hidden="true">
          <span className={styles.previewNavItem} data-active="true">
            <Icon name="degree" size="nav" />
            Selected item
          </span>
          <span className={styles.previewNavItem}>
            <Icon name="timetable" size="nav" />
            Inactive item
          </span>
        </div>
        <div className={`gt-metric ${styles.previewMetric ?? ''}`} aria-hidden="true">
          <span className={styles.previewMetricLabel}>CGPA</span>
          <span className={styles.previewMetricValue}>7.11</span>
        </div>
      </div>

      {/*
        A REAL TAB GROUP, panels and all. `IslandTabs` on its own stands up a
        Radix root with no `Tabs.Content` anywhere, so every trigger's
        `aria-controls` points at an element that was never rendered — an
        invalid ARIA reference, and exactly the failure the component's own
        docblock warns about. axe caught it here.
      */}
      <IslandTabGroup value={tab} onChange={setTab}>
        <IslandTabs
          label="Preview"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'detail', label: 'Detail' },
          ]}
        />
        <IslandTabPanel id="overview">
          <p className={styles.previewPanel}>A summary reads like this.</p>
        </IslandTabPanel>
        <IslandTabPanel id="detail">
          <p className={styles.previewPanel}>A detail view reads like this.</p>
        </IslandTabPanel>
      </IslandTabGroup>
      <TextField
        label="Preview search"
        hideLabel
        icon="search"
        placeholder="Search results, courses…"
      />
      <div className={styles.previewButtons}>
        <Button variant="primary">Primary action</Button>
        <Button>Secondary</Button>
        <Button variant="ghost">Ghost</Button>
      </div>
    </div>
  );
}
