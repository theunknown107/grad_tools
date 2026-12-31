import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageHeader } from '../src/components/ui/page.js';
import { haptic, hapticFor, setHapticsEnabled } from '../src/lib/haptics.js';

const vibrate = vi.fn(() => true);
beforeEach(() => {
  vibrate.mockClear();
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
});
afterEach(() => {
  cleanup();
  setHapticsEnabled(true);
});

const pressed = (html: string): Element => {
  document.body.innerHTML = html;
  return document.body.querySelector('i') ?? document.body;
};

describe('haptics', () => {
  it('picks the buzz from what was pressed', () => {
    expect(hapticFor(pressed('<button role="radio"><i></i></button>'))).toBe('selection');
    expect(hapticFor(pressed('<button role="switch"><i></i></button>'))).toBe('medium');
    expect(hapticFor(pressed('<button class="gt-primary"><i></i></button>'))).toBe('medium');
    expect(hapticFor(pressed('<a href="/x"><i></i></a>'))).toBe('light');
  });

  it('stays still for text and for a disabled control', () => {
    expect(hapticFor(pressed('<p><i></i></p>'))).toBeNull();
    expect(hapticFor(pressed('<button disabled><i></i></button>'))).toBeNull();
  });

  it('is silent once switched off', () => {
    haptic('light');
    setHapticsEnabled(false);
    haptic('light');
    expect(vibrate).toHaveBeenCalledTimes(1);
  });
});

describe('page header', () => {
  it('keeps the explanation behind a named button until it is asked for', async () => {
    render(<PageHeader title="Results" description="Every semester in one record." />);
    expect(screen.queryByText('Every semester in one record.')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'About this page' }));
    expect(await screen.findByText('Every semester in one record.')).toBeTruthy();
  });

  it('leaves facts on the page', () => {
    render(<PageHeader title="Semester 5" description={<span>9 courses</span>} />);
    expect(screen.getByText('9 courses')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'About this page' })).toBeNull();
  });
});
