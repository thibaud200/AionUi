import React from 'react';
import { Tooltip } from '@arco-design/web-react';
import { Shield } from '@icon-park/react';
import { useTranslation } from 'react-i18next';

type Props = {
  iconColor?: string;
  /** A member marked read-only in a full-access team, rather than a read-only team. */
  reviewOnly?: boolean;
};

/**
 * Stands in for the permission-mode picker in a read-only team: the members'
 * modes are locked, so there is nothing to pick.
 */
const TeamReadOnlyBadge: React.FC<Props> = ({ iconColor, reviewOnly = false }) => {
  const { t } = useTranslation();
  return (
    <Tooltip
      content={
        reviewOnly
          ? t('team.permission.reviewOnlyTooltip', {
              defaultValue:
                "Read-only: this member reads and reports. Its edits and commands are refused, and the Leader's mode does not change it. Pick another mode to lift read-only.",
            })
          : t('team.permission.readOnlyTooltip', {
              defaultValue:
                'Read-only team: edits and commands are refused for Claude, Codex and Antigravity; other assistants ask for your approval. Modes are locked.',
            })
      }
    >
      <span
        data-testid='team-read-only-badge'
        className='inline-flex items-center gap-4px whitespace-nowrap rounded-full border border-solid border-border-2 px-8px py-2px text-12px leading-18px text-t-secondary'
      >
        <Shield theme='outline' size='14' fill={iconColor} />
        {reviewOnly
          ? t('team.permission.reviewOnlyBadge', { defaultValue: 'Read-only' })
          : t('team.permission.readOnlyBadge', { defaultValue: 'Read-only' })}
      </span>
    </Tooltip>
  );
};

export default TeamReadOnlyBadge;
