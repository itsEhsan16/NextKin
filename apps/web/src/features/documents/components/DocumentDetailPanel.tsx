import type { CareerDocument } from '@nextkin/shared/models';
import type { Route } from 'next';

import { cn } from '@/lib/cn';
import { LinkExternal01 } from '@/ui/lineIcons';
import { useReveal } from '@/lib/useReveal';
import { AiCallout } from '@/ui/AiCallout';
import { DownloadIcon, SendIcon } from '@/ui/icons';
import { Skeleton } from '@/ui/Skeleton';
import { emptyDetail } from '@/ui/EmptyPanel';
import { PickHint } from '@/ui/PickHint';
import { StateView } from '@/ui/StateView';

import { documentMeta } from '../documentLibrary';
import { DocumentPreview } from './DocumentPreview';
import { FileTypeTile } from './FileTypeTile';
import { useDocumentFile } from '../useDocumentFiles';
import { DocumentMenu } from './DocumentMenu';
import { cardSurface, cardSurfaceLoading } from '@/ui/Card';
import { BUTTON_VARIANT } from '@/ui/buttonStyles';

export type DocumentDetailPanelProps = {
  document?: CareerDocument;
  /** `'empty'`: nothing to show — no document picked, or none at all (`hasAny`). */
  status: 'pending' | 'error' | 'success' | 'empty';
  hasAny: boolean;
  onRetry: () => void;
  className?: string;
};

const CARD = cardSurface;
const ACTION =
  'h-control-lg flex-1 gap-2 whitespace-nowrap rounded-md px-3 text-body-l font-semibold';

/**
 * The right column (286:2217): the open document's card and, under it, the way into applying with
 * it. The two scroll together, as one unit, only when the window is shorter than they are
 * (`toreview.md` §16).
 */
export function DocumentDetailPanel({
  document,
  status,
  hasAny,
  onRetry,
  className,
}: DocumentDetailPanelProps) {
  const reveal = useReveal(status === 'success', document?.id);

  return (
    <div
      className={cn(
        'min-h-0 overflow-y-auto',
        // Empty, the card fills the column, as a document's card and callout do.
        status === 'empty' && 'flex flex-1 flex-col',
        className,
      )}
    >
      {status === 'empty' && (
        <div className={emptyDetail}>
          {hasAny ? (
            <PickHint
              art="documents"
              title="Select a document"
              message="Choose one from the list to preview it."
              note="Everything you need, in one place 📁"
            />
          ) : (
            <PickHint
              art="documents"
              title="Nothing to preview yet"
              message="When a document is here, its preview shows here."
              note="Everything you need, in one place 📁"
            />
          )}
        </div>
      )}

      {/* As tall as the card and callout that replace it (`toreview.md` §84). */}
      {status === 'pending' && (
        <>
          <div className={cn(cardSurfaceLoading, 'flex flex-col gap-4 p-6')}>
            <div className="flex items-center gap-3">
              <Skeleton className="size-12 rounded-md" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            </div>
            <Skeleton className="mt-1 h-control-lg w-full rounded-md" />
            <Skeleton className="h-96 w-full rounded-md" />
          </div>
          <Skeleton className="mt-4 h-16 rounded-lg" />
        </>
      )}

      {(status === 'error' || (status === 'success' && !document)) && (
        <div className={cn(CARD, 'p-6')}>
          <StateView
            tone="danger"
            title="Couldn't load this document"
            message="Check your connection and try again."
            actionLabel="Try again"
            onAction={onRetry}
          />
        </div>
      )}

      {status === 'success' && document && (
        <>
          <DocumentDetailCard key={document.id} document={document} reveal={reveal} />
          {/* 286:2294, honest about where applying happens (DC-13): not an AI suggestion, so the
              muted tone. */}
          <div className="mt-4">
            <AiCallout
              tone="muted"
              title="Find a job to send it with"
              message="You apply on the employer’s site. Open a job to see where."
              href={'/jobs' as Route}
              icon={<SendIcon className="size-5 shrink-0 text-brand-600" />}
            />
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The open document (286:2218): tile, name, meta line and menu, then Open, which shows the file in
 * its own tab, and Download. The board's Share is left out: a certificate or an ID is not something
 * to hand a public link to (`toreview.md` §324).
 */
function DocumentDetailCard({ document, reveal }: { document: CareerDocument; reveal: boolean }) {
  const file = useDocumentFile(document);
  return (
    <section
      aria-label={document.title}
      // The frame stays put; its contents fade in (`toreview.md` §84).
      className={cn(CARD, 'p-6', reveal && '*:animate-reveal')}
    >
      <div className="flex items-center gap-4">
        <FileTypeTile format={document.format} size="card" />
        <div className="min-w-0 flex-1">
          <h2 className="text-h2 text-text-primary">{document.title}</h2>
          <p className="mt-1 text-body-m text-text-tertiary">{documentMeta(document)}</p>
        </div>
        <DocumentMenu document={document} />
      </div>

      <div className="mt-5 flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={file.busy}
          onClick={file.open}
          className={cn(BUTTON_VARIANT.primary, ACTION)}
        >
          Open
          <LinkExternal01 aria-hidden className="size-4 shrink-0" />
        </button>
        <button
          type="button"
          disabled={file.busy}
          onClick={file.download}
          className={cn(BUTTON_VARIANT.secondary, ACTION)}
        >
          <DownloadIcon aria-hidden className="size-4 shrink-0 text-text-secondary" />
          Download
        </button>
      </div>

      <div className="mt-5">
        <DocumentPreview document={document} />
      </div>
    </section>
  );
}
