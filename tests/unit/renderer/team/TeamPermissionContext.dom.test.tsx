import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const bridge = vi.hoisted(() => ({
  setConfigOption: vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    team: {
      setConfigOption: { invoke: bridge.setConfigOption },
      getConfigOptions: { invoke: vi.fn() },
      ensureSession: { invoke: vi.fn(() => Promise.resolve()) },
      setSessionMode: { invoke: vi.fn(() => Promise.resolve()) },
    },
  },
}));

import { TeamPermissionProvider, useTeamPermission } from '@/renderer/pages/team/hooks/TeamPermissionContext';

type Port = NonNullable<ReturnType<typeof useTeamPermission>>;

const renderProvider = (onChanged: () => void) => {
  let port: Port | null = null;
  const Probe = () => {
    port = useTeamPermission();
    return null;
  };
  render(
    <TeamPermissionProvider
      team_id='team-1'
      isLeaderAgent={false}
      leaderConversationId='conv-lead'
      allConversationIds={['conv-lead', 'conv-reviewer', 'conv-writer']}
      runtimeStartingConversationIds={new Set()}
      reviewOnlyConversationIds={new Set(['conv-reviewer'])}
      onReviewOnlyMemberModeChanged={onChanged}
    >
      <Probe />
    </TeamPermissionProvider>
  );
  return () => port as unknown as Port;
};

describe('TeamPermissionProvider', () => {
  beforeEach(() => {
    bridge.setConfigOption.mockReset();
    bridge.setConfigOption.mockResolvedValue({ confirmation: 'observed' });
  });

  it('keeps a read-only member pickable and reloads the roster once its mode is picked', async () => {
    const onChanged = vi.fn();
    const port = renderProvider(onChanged);
    expect(port().isReviewOnly('conv-reviewer')).toBe(true);

    await port().configOptionsPort.setConfigOption?.('conv-reviewer', 'mode', 'auto');
    expect(bridge.setConfigOption).toHaveBeenCalledWith({
      team_id: 'team-1',
      conversation_id: 'conv-reviewer',
      option_id: 'mode',
      value: 'auto',
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));

    await port().configOptionsPort.setConfigOption?.('conv-writer', 'mode', 'auto');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('does not reload the roster when the switch was refused', async () => {
    bridge.setConfigOption.mockRejectedValueOnce(new Error('member busy'));
    const onChanged = vi.fn();
    const port = renderProvider(onChanged);

    await expect(port().configOptionsPort.setConfigOption?.('conv-reviewer', 'mode', 'auto')).rejects.toThrow(
      'member busy'
    );
    expect(onChanged).not.toHaveBeenCalled();
  });
});
