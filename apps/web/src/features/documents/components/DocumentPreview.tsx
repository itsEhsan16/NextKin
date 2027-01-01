'use client';

import type { CareerDocument } from '@nextkin/shared/models';
import { useDocumentImage } from '@nextkin/shared/queries';

import { resolveImageSrc } from '@/ui/assets';
import { Skeleton } from '@/ui/Skeleton';

import { FORMAT_LABEL } from '../documentLibrary';
import { FileTypeTile } from './FileTypeTile';

/**
 * What the detail card shows under its actions: a picture shows itself; anything else is a file the
 * browser opens in its own tab, and the card says so rather than faking a page.
 */
export function DocumentPreview({ document }: { document: CareerDocument }) {
  const image = useDocumentImage(document);
  const src = resolveImageSrc(image.data);

  if (image.isLoading) return <Skeleton className="h-72 rounded-md" />;
  if (src)
    return (
      <div className="flex justify-center rounded-md bg-neutral-50 p-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived link; next/image would fetch and keep a copy */}
        <img src={src} alt={document.title} className="max-h-96 rounded-md object-contain" />
      </div>
    );

  return (
    <div className="flex flex-col items-center gap-2 rounded-md bg-neutral-50 px-6 py-16 text-center">
      <FileTypeTile format={document.format} size="preview" />
      <p className="mt-1 text-title-l text-text-primary">{FORMAT_LABEL[document.format]} file</p>
      <p className="max-w-xs text-body-s text-text-secondary">
        {document.format === 'docx'
          ? 'Word files download to your computer when you open them.'
          : 'Open shows the whole file in a new tab.'}
      </p>
    </div>
  );
}
