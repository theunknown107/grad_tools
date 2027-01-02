/** "Delete all my data" (V1): what it removes, what it leaves, and what it waits for. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { clear, get, keys, set } from 'idb-keyval';
import { DeleteDeviceDataCard } from '../src/features/auth/DeleteDeviceDataCard.js';
import { deleteAllDeviceData, writeValue } from '../src/repositories/local/store.js';

const native = vi.hoisted(() => ({
  choose: vi.fn<(options: { name: string }) => Promise<{ chosen: boolean }>>(),
  write: vi.fn<(options: { data: string }) => Promise<{ name: string }>>(),
}));
vi.mock('@capacitor/core', async (original) => ({
  ...(await original<object>()),
  registerPlugin: () => native,
}));

const LOCAL = ['gradtools:v1:theme', 'gradtools:haptics', 'sb-synthetic-auth-token', '__clerk_env'];

beforeEach(async () => {
  await clear();
  window.localStorage.clear();
  await writeValue(null, 'results', [{ id: 'r-1' }]);
  await writeValue('user_old', 'results', [{ id: 'r-2' }]);
  await set('other-app:note', 'keep');
  for (const key of LOCAL) window.localStorage.setItem(key, '{}');
  window.localStorage.setItem('other-app:setting', 'keep');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  native.choose.mockReset();
  native.write.mockReset();
});

const openDialog = async () => {
  const onDeleted = vi.fn();
  render(<DeleteDeviceDataCard onDeleted={onDeleted} />);
  await userEvent.click(screen.getByRole('button', { name: 'Delete all my data' }));
  return onDeleted;
};

describe('Delete all my data', () => {
  it('removes every scope and setting of this app, and nothing else', async () => {
    await deleteAllDeviceData();
    expect(await keys()).toEqual(['other-app:note']);
    expect(Object.keys(window.localStorage)).toEqual(['other-app:setting']);
  });

  it('deletes only after the box is ticked and the button pressed', async () => {
    const onDeleted = await openDialog();
    const confirm = screen.getByRole('button', { name: 'Delete everything' });
    await userEvent.click(confirm);
    expect(await keys()).toHaveLength(3);
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(confirm);
    await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
    expect(await keys()).toEqual(['other-app:note']);
  });

  it('cancelling deletes nothing, and the tick is not remembered', async () => {
    const onDeleted = await openDialog();
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await keys()).toHaveLength(3);
    expect(Object.keys(window.localStorage)).toHaveLength(5);
    expect(onDeleted).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Delete all my data' }));
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Delete everything' }).disabled,
    ).toBe(true);
  });

  it('says so and keeps everything when the records cannot be deleted', async () => {
    const onDeleted = await openDialog();
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(() => {
      throw new Error('synthetic failure');
    });
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Delete everything' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/still here/);
    vi.restoreAllMocks();
    expect(await get('gradtools:v1:anon:results')).toEqual([{ id: 'r-1' }]);
    expect(Object.keys(window.localStorage)).toHaveLength(5);
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it.each([
    [
      'says where once Android has written the file',
      true,
      () => Promise.resolve({ name: 'b (1).json' }),
      /saved as b \(1\)\.json/,
    ],
    [
      'claims nothing when the save screen is closed',
      false,
      () => Promise.reject(new Error('not reached')),
      /The file holds your records/,
    ],
    [
      'says so when the file was not written',
      true,
      () => Promise.reject(new Error('disk full')),
      /was not saved/,
    ],
  ])('in the Android app, the backup %s', async (_, chosen, write, message) => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');
    native.choose.mockResolvedValue({ chosen });
    native.write.mockImplementation(write);
    await openDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Save a backup first' }));
    await waitFor(() => expect(native.choose).toHaveBeenCalledOnce());
    expect(await screen.findByText(message)).toBeTruthy();
    expect(native.write).toHaveBeenCalledTimes(chosen ? 1 : 0);
    if (chosen) expect(native.write.mock.calls[0]?.[0].data).toContain('gradtools-local-backup');
    expect(click).not.toHaveBeenCalled();
    expect(await keys()).toHaveLength(3);
  });
});
