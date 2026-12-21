import React from 'react';
import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Frame = { type: string; data: unknown; conversation_id: string; position?: string };

const bridge = vi.hoisted(() => ({
  loadMessages: vi.fn(),
  onFrame: undefined as ((frame: Frame) => void) | undefined,
  onReconnected: undefined as (() => void) | undefined,
  unsubscribe: vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    conversation: {
      responseStream: {
        on: (handler: (frame: Frame) => void) => {
          bridge.onFrame = handler;
          return bridge.unsubscribe;
        },
      },
    },
    realtime: {
      reconnected: {
        on: (handler: () => void) => {
          bridge.onReconnected = handler;
          return bridge.unsubscribe;
        },
      },
    },
  },
}));

vi.mock('@/renderer/utils/chat/messagePagination', () => ({
  loadAllConversationMessagesPaged: bridge.loadMessages,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, options: Record<string, unknown>) =>
      String(options.defaultValue).replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(options[name])),
  }),
}));

import PendingConfirmationBadge from '@/renderer/pages/team/attention/PendingConfirmationBadge';
import MemberStatsBar from '@/renderer/pages/team/memberStats/MemberStatsBar';
import { useTeamMemberStats } from '@/renderer/pages/team/memberStats/useTeamMemberStats';

const MINUTE = 60_000;
const toolContent = (call_id: string, name: string, args: Record<string, unknown>) => ({ call_id, name, args });
const stored = (call_id: string, created_at: number, args: Record<string, unknown> = { Path: `${call_id}.ts` }) => ({
  id: call_id,
  conversation_id: 'conv-1',
  type: 'tool_call',
  position: 'left',
  created_at,
  content: toolContent(call_id, 'read_file', args),
});
const frame = (call_id: string, conversation_id = 'conv-1'): Frame => ({
  type: 'tool_call',
  data: toolContent(call_id, 'read_file', { path: `${call_id}.ts` }),
  conversation_id,
});
const flush = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe('useTeamMemberStats', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: 10 * MINUTE });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    bridge.loadMessages.mockResolvedValue([stored('a', 8 * MINUTE), stored('b', 9 * MINUTE)]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts the stored messages, then adds live frames', async () => {
    const { result } = renderHook(() => useTeamMemberStats(['conv-1']));
    await flush();
    expect(result.current['conv-1']).toEqual({ actions: 2, commands: 0, filesRead: 2, workedMs: MINUTE });

    act(() => bridge.onFrame?.(frame('c')));
    await flush(1000);

    expect(result.current['conv-1']).toEqual({ actions: 3, commands: 0, filesRead: 3, workedMs: 2 * MINUTE });
  });

  it('keeps the frames received while the history is loading', async () => {
    let finishLoad: (messages: unknown[]) => void = () => {};
    bridge.loadMessages.mockReturnValue(new Promise((resolve) => (finishLoad = resolve)));
    const { result } = renderHook(() => useTeamMemberStats(['conv-1']));

    act(() => bridge.onFrame?.(frame('b')));
    act(() => bridge.onFrame?.(frame('c')));
    finishLoad([stored('a', 8 * MINUTE), stored('b', 9 * MINUTE)]);
    await flush();

    // `b` is both stored and streamed: one action.
    expect(result.current['conv-1']?.actions).toBe(3);
  });

  it('does not count the pause after a finished turn', async () => {
    const { result } = renderHook(() => useTeamMemberStats(['conv-1']));
    await flush();

    act(() => bridge.onFrame?.({ type: 'finish', data: null, conversation_id: 'conv-1' }));
    await flush(2 * MINUTE);
    act(() => bridge.onFrame?.(frame('c')));
    await flush(1000);

    expect(result.current['conv-1']).toMatchObject({ actions: 3, workedMs: MINUTE });
  });

  it('shows nothing when the history cannot be read', async () => {
    bridge.loadMessages.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useTeamMemberStats(['conv-1']));
    await flush();

    act(() => bridge.onFrame?.(frame('c')));
    await flush(1000);

    expect(result.current['conv-1']).toBeUndefined();
  });

  it('reads the history again after a reconnection, and keeps the totals if that fails', async () => {
    const { result } = renderHook(() => useTeamMemberStats(['conv-1']));
    await flush();

    bridge.loadMessages.mockResolvedValueOnce([
      stored('a', 7 * MINUTE),
      stored('b', 8 * MINUTE),
      stored('c', 9 * MINUTE),
    ]);
    act(() => bridge.onReconnected?.());
    await flush();
    expect(result.current['conv-1']?.actions).toBe(3);

    bridge.loadMessages.mockRejectedValueOnce(new Error('offline'));
    act(() => bridge.onReconnected?.());
    await flush();
    act(() => bridge.onFrame?.(frame('d')));
    await flush(1000);
    expect(result.current['conv-1']?.actions).toBe(4);
  });

  it('ignores other conversations and stops listening on unmount', async () => {
    const { result, unmount } = renderHook(() => useTeamMemberStats(['conv-1']));
    await flush();

    act(() => bridge.onFrame?.(frame('c', 'conv-2')));
    await flush(1000);
    expect(result.current['conv-1']?.actions).toBe(2);

    unmount();
    expect(bridge.unsubscribe).toHaveBeenCalledTimes(2);
  });

  it('loads nothing without members', () => {
    renderHook(() => useTeamMemberStats([]));

    expect(bridge.loadMessages).not.toHaveBeenCalled();
  });
});

describe('MemberStatsBar', () => {
  it('shows the time, actions and files read', () => {
    render(<MemberStatsBar stats={{ actions: 12, commands: 0, filesRead: 7, workedMs: 3 * MINUTE }} />);

    expect(screen.getByTestId('team-member-stats')).toHaveTextContent('≈ 3 minActions: 12Files read: 7');
    expect(screen.queryByText(/Commands/)).not.toBeInTheDocument();
  });

  it('does not claim zero files for a member that reads through commands', () => {
    render(<MemberStatsBar stats={{ actions: 4, commands: 4, filesRead: 0, workedMs: 1000 }} />);

    expect(screen.getByTestId('team-member-stats')).toHaveTextContent('Under 1 minActions: 4Files read: ?Commands: 4');
  });

  it('stays hidden until the member has done something', () => {
    const { rerender } = render(<MemberStatsBar />);
    rerender(<MemberStatsBar stats={{ actions: 0, commands: 0, filesRead: 0, workedMs: 0 }} />);

    expect(screen.queryByTestId('team-member-stats')).not.toBeInTheDocument();
  });
});

describe('PendingConfirmationBadge', () => {
  it('appears only while a request is waiting', () => {
    const { rerender } = render(<PendingConfirmationBadge count={0} />);
    expect(screen.queryByTestId('team-pending-confirmation')).not.toBeInTheDocument();

    // The badge is a button: a click lists the waiting requests (see PendingConfirmationBadge.dom.test.tsx).
    rerender(<PendingConfirmationBadge count={2} />);
    const badge = screen.getByRole('button', { name: /Waiting for you/ });
    expect(badge).toHaveAttribute('data-testid', 'team-pending-confirmation');
    expect(badge).toHaveAttribute('title', expect.stringContaining('Pending requests: 2'));
  });
});
