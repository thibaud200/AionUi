/**
 * @license
 * Copyright 2025 AionUi (aionui.com)
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useState } from 'react';
import { Message, Modal, Select } from '@arco-design/web-react';
import { useTranslation } from 'react-i18next';
import { ipcBridge } from '@/common';
import { isBackendHttpError } from '@/common/adapter/httpBridge';
import type { TeamPermissionPolicy } from '@/common/types/team/teamTypes';

type Props = {
  team_id: string;
  value: TeamPermissionPolicy;
  /** Reload the team once its policy changed, so every view follows it. */
  onChanged: () => Promise<unknown> | void;
};

/**
 * The team's permissions, changeable after creation whatever was picked then.
 * A change restarts the members under the new permissions, so it is confirmed
 * first and refused by the backend while a member is working.
 */
const TeamPermissionSwitch: React.FC<Props> = ({ team_id, value, onChanged }) => {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);

  const labelOf = useCallback(
    (policy: TeamPermissionPolicy) =>
      policy === 'read_only'
        ? t('team.permission.readOnlyBadge', { defaultValue: 'Read-only' })
        : t('team.create.permissionFullAccess', { defaultValue: 'Full access' }),
    [t]
  );

  const applyPolicy = useCallback(
    async (next: TeamPermissionPolicy) => {
      setSaving(true);
      try {
        await ipcBridge.team.setPermissionPolicy.invoke({ team_id, permission_policy: next });
        await onChanged();
        Message.success(t('team.permission.changeSuccess', { defaultValue: 'Team permissions changed' }));
      } catch (error) {
        if (isBackendHttpError(error) && error.code === 'TEAM_MEMBER_BUSY') {
          Message.error(
            t('team.permission.changeBusy', {
              defaultValue: 'A member is still working. Try again once it has finished.',
            })
          );
        } else {
          Message.error(t('team.permission.changeFailed', { defaultValue: "Couldn't change the team permissions" }));
        }
      } finally {
        setSaving(false);
      }
    },
    [onChanged, t, team_id]
  );

  const handleChange = useCallback(
    (next: TeamPermissionPolicy) => {
      if (next === value || saving) return;
      Modal.confirm({
        title: t('team.permission.changeTitle', {
          defaultValue: 'Change the team permissions to {{policy}}?',
          policy: labelOf(next),
        }),
        content:
          next === 'read_only'
            ? t('team.permission.changeToReadOnly', {
                defaultValue:
                  'Every member restarts read-only: it reads and reports, and modes are locked. Conversations are kept.',
              })
            : t('team.permission.changeToFullAccess', {
                defaultValue:
                  'Every member restarts with full access, except the members marked read-only. Modes can be picked again. Conversations are kept.',
              }),
        okText: t('team.permission.changeConfirm', { defaultValue: 'Change' }),
        cancelText: t('common.cancel'),
        onOk: () => applyPolicy(next),
      });
    },
    [applyPolicy, labelOf, saving, t, value]
  );

  return (
    <div className='flex items-center gap-6px' data-testid='team-permission-switch'>
      <span className='text-12px text-[color:var(--color-text-3)] whitespace-nowrap select-none'>
        {t('team.create.permissionLabel', { defaultValue: 'Team permissions' })}
      </span>
      <Select
        size='mini'
        value={value}
        loading={saving}
        disabled={saving}
        onChange={handleChange}
        triggerProps={{ autoAlignPopupWidth: false }}
        style={{ width: 'auto', minWidth: 120 }}
        data-testid='team-permission-select'
      >
        <Select.Option value='read_only'>{labelOf('read_only')}</Select.Option>
        <Select.Option value='full_access'>{labelOf('full_access')}</Select.Option>
      </Select>
    </div>
  );
};

export default TeamPermissionSwitch;
