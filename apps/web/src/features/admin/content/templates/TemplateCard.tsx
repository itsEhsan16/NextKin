'use client';

import type { ResumeTemplate, TemplateStatus } from '@nextkin/shared/models';

import { AdminIcon } from '@/ui/animated/AdminIcon';

import { AdminBadge } from '../../ui/AdminBadge';
import { AdminCard } from '../../ui/AdminCard';
import { formatCount, formatPaddedShort } from '../format';
import { TemplateThumbnail } from './TemplateThumbnail';

const STATUS: Record<TemplateStatus, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  published: { label: 'Published', tone: 'success' },
  draft: { label: 'Draft', tone: 'warning' },
  archived: { label: 'Archived', tone: 'neutral' },
};

/** What the card says about use: in use, not yet, or still used though archived (407:1841). */
function usageOf(t: ResumeTemplate): string {
  if (t.status === 'archived') {
    const when = t.archivedAt ? ` · archived ${formatPaddedShort(t.archivedAt)}` : '';
    return t.inUse > 0
      ? `Still used by ${formatCount(t.inUse)} resumes${when}`
      : `Not in use${when}`;
  }
  if (t.inUse === 0)
    return `Not in use yet · edited ${formatPaddedShort(t.editedAt)} by ${t.editedBy}`;
  return `In use by ${formatCount(t.inUse)} resumes`;
}

/**
 * One template (Figma 407:1841): its sketch, whether it's certified ATS-safe, its state and
 * revision, and how many resumes use it.
 */
export function TemplateCard({ template }: { template: ResumeTemplate }) {
  const archived = template.status === 'archived';

  return (
    <AdminCard icon="File06" title={template.name} bodyClassName="gap-3.5">
      <TemplateThumbnail layout={template.layout} dimmed={archived} />
      <div className="flex flex-wrap items-center gap-1.5">
        {template.atsSafe ? (
          <AdminBadge tone="success" icon={<AdminIcon name="Check" size="xs" />}>
            ATS-safe
          </AdminBadge>
        ) : (
          <AdminBadge tone="warning" icon={<AdminIcon name="Clock" size="xs" />}>
            ATS check pending
          </AdminBadge>
        )}
        <AdminBadge tone={STATUS[template.status].tone} dot>
          {STATUS[template.status].label}
        </AdminBadge>
        {template.rev > 0 && <AdminBadge tone="neutral">rev {template.rev}</AdminBadge>}
      </div>
      <p className="text-body-s text-text-secondary">{usageOf(template)}</p>
    </AdminCard>
  );
}
