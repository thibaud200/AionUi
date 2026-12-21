/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
  setPermissionPolicy: vi.fn(),
  confirm: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: { defaultValue?: string; policy?: string }) =>
      (o?.defaultValue ?? key).replace('{{policy}}', o?.policy ?? ''),
  }),
}));

vi.mock('@/common', () => ({
  ipcBridge: { team: { setPermissionPolicy: { invoke: mocks.setPermissionPolicy } } },
}));

vi.mock('@arco-design/web-react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@arco-design/web-react')>();
  return {
    ...actual,
    Modal: { ...actual.Modal, confirm: mocks.confirm },
    Message: { ...actual.Message, success: mocks.success, error: mocks.error },
  };
});

import { BackendHttpError } from '@/common/adapter/httpBridge';
import TeamPermissionSwitch from '@/renderer/pages/team/components/permission/TeamPermissionSwitch';

type ConfirmConfig = { title: string; content: string; onOk: () => Promise<void> };

const pick = async (label: string) => {
  // The popup is still animating in when the option is clicked.
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  await user.click(screen.getByTestId('team-permission-switch').querySelector('.arco-select-view') as Element);
  await user.click(await screen.findByRole('option', { name: label }));
};

const lastConfirm = () => mocks.confirm.mock.calls.at(-1)?.[0] as ConfirmConfig;

beforeEach(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: () => ({
        matches: false,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
  }
  mocks.setPermissionPolicy.mockReset().mockResolvedValue(undefined);
  mocks.confirm.mockReset();
  mocks.success.mockReset();
  mocks.error.mockReset();
});

afterEach(() => cleanup());

describe('TeamPermissionSwitch', () => {
  it('turns a read-only team into a full-access one after confirmation', async () => {
    const onChanged = vi.fn();
    render(<TeamPermissionSwitch team_id='team-1' value='read_only' onChanged={onChanged} />);
    expect(screen.getByTestId('team-permission-switch').textContent).toContain('Read-only');

    await pick('Full access');
    expect(mocks.setPermissionPolicy).not.toHaveBeenCalled();
    const config = lastConfirm();
    expect(config.title).toBe('Change the team permissions to Full access?');
    expect(config.content).toMatch(/except the members marked read-only/);

    await config.onOk();
    expect(mocks.setPermissionPolicy).toHaveBeenCalledWith({ team_id: 'team-1', permission_policy: 'full_access' });
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(mocks.success).toHaveBeenCalledWith('Team permissions changed');
  });

  it('turns a full-access team read-only, and explains that modes lock', async () => {
    render(<TeamPermissionSwitch team_id='team-1' value='full_access' onChanged={vi.fn()} />);
    await pick('Read-only');
    const config = lastConfirm();
    expect(config.content).toMatch(/modes are locked/);
    await config.onOk();
    expect(mocks.setPermissionPolicy).toHaveBeenCalledWith({ team_id: 'team-1', permission_policy: 'read_only' });
  });

  it('says a member is still working when the backend refuses for that reason', async () => {
    mocks.setPermissionPolicy.mockRejectedValueOnce(
      new BackendHttpError({
        method: 'PATCH',
        path: '/api/teams/team-1/permission-policy',
        status: 409,
        body: { code: 'TEAM_MEMBER_BUSY', error: 'Team member is busy' },
      })
    );
    const onChanged = vi.fn();
    render(<TeamPermissionSwitch team_id='team-1' value='read_only' onChanged={onChanged} />);
    await pick('Full access');
    await lastConfirm().onOk();

    await waitFor(() =>
      expect(mocks.error).toHaveBeenCalledWith('A member is still working. Try again once it has finished.')
    );
    expect(onChanged).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it('reports any other failure without reloading the team', async () => {
    mocks.setPermissionPolicy.mockRejectedValueOnce(new Error('network down'));
    const onChanged = vi.fn();
    render(<TeamPermissionSwitch team_id='team-1' value='read_only' onChanged={onChanged} />);
    await pick('Full access');
    await lastConfirm().onOk();

    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith("Couldn't change the team permissions"));
    expect(onChanged).not.toHaveBeenCalled();
  });
});
