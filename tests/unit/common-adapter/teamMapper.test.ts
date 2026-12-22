/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  fromBackendAssistant,
  fromBackendTeam,
  normalizeTeamStatus,
  toBackendAssistant,
} from '@/common/adapter/teamMapper';

const contextResetReady = {
  context_reset: { supported: true, availability: 'ready' },
} as const;

describe('teamMapper', () => {
  describe('normalizeTeamStatus', () => {
    it.each([
      ['pending', 'pending'],
      ['idle', 'idle'],
      ['working', 'active'],
      ['thinking', 'active'],
      ['tool_use', 'active'],
      ['completed', 'completed'],
      ['error', 'failed'],
      ['dormant', 'dormant'],
      ['unknown', 'idle'],
      [undefined, 'idle'],
    ] as const)('maps backend status %s to UI status %s', (raw, expected) => {
      expect(normalizeTeamStatus(raw)).toBe(expected);
    });

    it('passes dormant through without collapsing to idle', () => {
      expect(normalizeTeamStatus('dormant')).toBe('dormant');
      expect(normalizeTeamStatus('idle')).toBe('idle');
    });
  });

  it('uses normalized status when mapping backend agents', () => {
    const assistant = fromBackendAssistant({
      ...contextResetReady,
      slot_id: 'slot-1',
      conversation_id: 'conversation-1',
      role: 'teammate',
      backend: 'claude',
      name: 'Worker',
      status: 'thinking',
    });

    expect(assistant.status).toBe('active');
  });

  it('maps backend agent fields into assistant-first frontend runtime fields', () => {
    const assistant = fromBackendAssistant({
      ...contextResetReady,
      slot_id: 'slot-1',
      conversation_id: 'conversation-1',
      role: 'teammate',
      assistant_backend: 'codex',
      backend: 'claude',
      assistant_name: 'Writer',
      agent_type: 'claude',
      agent_name: 'Worker',
      status: 'idle',
    });

    expect(assistant.assistant_backend).toBe('codex');
    expect(assistant.assistant_name).toBe('Writer');
    expect(assistant).not.toHaveProperty('agent_type');
    expect(assistant).not.toHaveProperty('agent_name');
  });

  it('reads only an explicit read_only policy as read-only; older teams are full access', () => {
    const base = { id: 'team-1', name: 'Alpha', workspace: '/tmp/ws', workspace_mode: 'shared', assistants: [] };
    expect(fromBackendTeam({ ...base, permission_policy: 'read_only' }).permission_policy).toBe('read_only');
    expect(fromBackendTeam({ ...base, permission_policy: 'full_access' }).permission_policy).toBe('full_access');
    expect(fromBackendTeam(base).permission_policy).toBe('full_access');
    expect(fromBackendTeam({ ...base, permission_policy: 'something-else' }).permission_policy).toBe('full_access');
  });

  it('reads the review-only member flag and the modes-before-start choice', () => {
    const contextReset = { supported: false, availability: 'unsupported' };
    const team = fromBackendTeam({
      id: 'team-1',
      name: 'Alpha',
      workspace: '/tmp/ws',
      workspace_mode: 'shared',
      member_modes_before_start: true,
      assistants: [
        { slot_id: 's1', conversation_id: 'c1', role: 'lead', backend: 'claude', context_reset: contextReset },
        {
          slot_id: 's2',
          conversation_id: 'c2',
          role: 'teammate',
          backend: 'codex',
          read_only: true,
          context_reset: contextReset,
        },
      ],
    });
    expect(team.member_modes_before_start).toBe(true);
    expect(team.assistants.map((assistant) => assistant.read_only)).toEqual([false, true]);
    expect(
      fromBackendTeam({ id: 't', name: 'n', workspace: '', workspace_mode: 'shared', assistants: [] })
        .member_modes_before_start
    ).toBe(false);
  });

  it('sends read_only for a review-only member only', () => {
    const base = { role: 'teammate' as const, assistant_name: 'Codex', assistant_id: 'assistant-1' };
    expect(toBackendAssistant({ ...base, read_only: true })).toMatchObject({ read_only: true });
    expect(toBackendAssistant(base)).not.toHaveProperty('read_only');
    expect(toBackendAssistant({ ...base, read_only: false })).not.toHaveProperty('read_only');
  });

  it('prefers assistant-first team response fields while keeping legacy aliases hydrated', () => {
    const team = fromBackendTeam({
      id: 'team-1',
      name: 'Alpha',
      workspace: '/tmp/ws',
      workspace_mode: 'shared',
      leader_assistant_id: 'slot-lead',
      assistants: [
        {
          ...contextResetReady,
          slot_id: 'slot-lead',
          conversation_id: 'conv-1',
          role: 'leader',
          assistant_backend: 'codex',
          assistant_name: 'Lead',
          status: 'idle',
        },
      ],
      created_at: 1,
      updated_at: 2,
    });

    expect(team.leader_assistant_id).toBe('slot-lead');
    expect(team.leader_agent_id).toBe('slot-lead');
    expect(team.assistants).toHaveLength(1);
    expect(team.agents).toHaveLength(1);
  });

  it('prefers the concrete backend over generic agent_type when hydrating assistant runtime fields', () => {
    const assistant = fromBackendAssistant({
      ...contextResetReady,
      slot_id: 'slot-1',
      conversation_id: 'conversation-1',
      role: 'teammate',
      backend: 'claude',
      agent_type: 'acp',
      agent_name: 'Worker',
      status: 'idle',
    });

    expect(assistant.assistant_backend).toBe('claude');
    expect(assistant).not.toHaveProperty('conversation_type');
  });

  it('hydrates assistant identity from assistant_id', () => {
    expect(
      fromBackendAssistant({
        ...contextResetReady,
        slot_id: 'slot-1',
        conversation_id: 'conversation-1',
        role: 'teammate',
        backend: 'aionrs',
        name: 'Worker',
        assistant_id: 'assistant-1',
      }).assistant_id
    ).toBe('assistant-1');
  });

  it('ignores legacy custom_agent_id when assistant_id is absent from the backend payload', () => {
    expect(
      fromBackendAssistant({
        ...contextResetReady,
        slot_id: 'slot-2',
        conversation_id: 'conversation-2',
        role: 'teammate',
        backend: 'aionrs',
        name: 'Worker',
        custom_agent_id: 'assistant-legacy',
      }).assistant_id
    ).toBeUndefined();
  });

  it('preserves assistant identity when serializing agents back to the backend payload', () => {
    expect(
      toBackendAssistant({
        role: 'leader',
        assistant_backend: 'aionrs',
        assistant_name: 'Aion CLI',
        status: 'pending',
        assistant_id: 'assistant-1',
      })
    ).toMatchObject({
      name: 'Aion CLI',
      role: 'lead',
      assistant_id: 'assistant-1',
    });
  });

  it('rejects a backend payload that omits the required context-reset capability', () => {
    expect(() =>
      fromBackendAssistant({
        slot_id: 'slot-1',
        conversation_id: 'conversation-1',
        role: 'teammate',
        backend: 'claude',
        name: 'Worker',
      })
    ).toThrow('Invalid team context-reset capability');
  });

  it('omits backend for new assistant-led payloads so the backend can derive it from assistant identity', () => {
    expect(
      toBackendAssistant({
        role: 'teammate',
        assistant_backend: 'codex',
        assistant_name: 'Writer',
        status: 'pending',
        assistant_id: 'assistant-writer',
        model: 'gpt-5',
      })
    ).not.toHaveProperty('backend');
  });

  it('rejects new team payloads without assistant identity', () => {
    expect(() =>
      toBackendAssistant({
        role: 'teammate',
        assistant_backend: 'acp',
        assistant_name: 'Legacy Worker',
        status: 'pending',
        model: 'claude',
      })
    ).toThrow('assistant_id is required');
  });
});
