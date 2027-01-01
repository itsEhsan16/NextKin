'use client';

import type { CareerDocument } from '@nextkin/shared/models';
import { queryPhase, useDocuments } from '@nextkin/shared/queries';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';

import { cn } from '@/lib/cn';
import { UPLOAD_DOCUMENT_EVENT } from '@/navigation/topBarEvents';
import { PageHeader } from '@/navigation/PageHeader';
import { pageFillInBar, pageFrameInBar } from '@/ui/pageFrame';
import { PillTabs } from '@/ui/PillTabs';
import { ResultsBar } from '@/ui/ResultsBar';
import { Spinner } from '@/ui/Spinner';
import { StateView } from '@/ui/StateView';

import { DocumentDetailPanel } from '../components/DocumentDetailPanel';
import { DocumentList } from '../components/DocumentList';
import { DocumentsToolbar } from '../components/DocumentsToolbar';
import {
  countByTab,
  DOCUMENT_COMPARATORS,
  DOCUMENT_SORT_OPTIONS,
  DOCUMENT_TABS,
  inTab,
  matchesDocumentSearch,
  type DocumentSort,
  type DocumentTab,
  type DocumentView,
} from '../documentLibrary';
import { DOCUMENT_ACCEPT, useUploadDocument } from '../useDocumentFiles';

const NONE: CareerDocument[] = [];

/**
 * "05 · Documents" (286:2026): the other lists' frame around the candidate's own files, at the
 * compact density (`toreview.md` §16) in the board's 55:45 split.
 *
 * The search, sort and layout switch, the pills and the count sit over a list that is the page's
 * one scroller. The right column opens with the character, then the open document's card and the
 * way into applying with it. The pills count what the search leaves, so a pill and the count under
 * it always agree. Selection works as on the other lists: an explicit pick while it is in view,
 * otherwise the list's first row, derived during render.
 */
export function DocumentsScreen() {
  const [tab, setTab] = useState<DocumentTab>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<DocumentSort>('updated');
  const [view, setView] = useState<DocumentView>('list');
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);

  const documents = useDocuments();

  // A file just added opens, whatever the list was narrowed to.
  const picker = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useUploadDocument((added) => {
    setTab('all');
    setSearch('');
    setSort('updated');
    setSelectedId(added.id);
  });
  const pick = () => picker.current?.click();
  useEffect(() => {
    const open = () => picker.current?.click();
    window.addEventListener(UPLOAD_DOCUMENT_EVENT, open);
    return () => window.removeEventListener(UPLOAD_DOCUMENT_EVENT, open);
  }, []);

  const all = documents.data ?? NONE;
  // The field echoes every keystroke at once; the list follows at a lower priority, so typing
  // never waits on the page re-rendering.
  const query = useDeferredValue(search);
  const searched = useMemo(
    () => all.filter((document) => matchesDocumentSearch(document, query)),
    [all, query],
  );
  const counts = useMemo(() => countByTab(searched), [searched]);
  const visible = useMemo(
    () => searched.filter((document) => inTab(tab, document)).sort(DOCUMENT_COMPARATORS[sort]),
    [searched, tab, sort],
  );

  // Data first: a failed background refresh leaves the list on screen (`toreview.md` §84).
  const listStatus = queryPhase(documents);
  const selected = visible.find((document) => document.id === selectedId) ?? visible[0];
  const detailStatus = listStatus === 'success' ? (selected ? 'success' : 'empty') : listStatus;

  const reset = () => {
    setTab('all');
    setSearch('');
  };

  return (
    <div className={cn(pageFrameInBar, pageFillInBar, 'flex flex-col')}>
      {/* The page's plain name; the work starts under it (owner, 2026-12-14: headers said the same thing three times). */}
      <PageHeader title="Documents" />
      <input
        ref={picker}
        type="file"
        accept={DOCUMENT_ACCEPT}
        aria-label="Upload a document"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file && !uploading) upload(file);
        }}
      />

      {/* A list that never loaded is one error with one retry, not one per column; the user query
          no longer gates the page (redesign R6d). */}
      {listStatus === 'error' && all.length === 0 ? (
        <div className="mt-6 flex flex-1 items-center justify-center">
          <StateView
            tone="danger"
            title="Couldn't load your documents"
            message="Check your connection and try again."
            actionLabel="Try again"
            onAction={() => void documents.refetch()}
          />
        </div>
      ) : (
        <div className="mt-4 grid min-h-0 flex-1 gap-6 md:grid-cols-[55fr_45fr]">
          <div className="flex min-h-0 min-w-0 flex-col gap-4">
            <DocumentsToolbar
              search={search}
              onSearchChange={setSearch}
              view={view}
              onViewChange={setView}
            />
            <PillTabs
              tabs={DOCUMENT_TABS}
              active={tab}
              counts={listStatus === 'success' ? counts : undefined}
              onChange={setTab}
              label="Document types"
              compact
            />
            <ResultsBar
              count={listStatus === 'success' ? visible.length : undefined}
              loading={listStatus === 'pending'}
              noun={{ one: 'document', other: 'documents' }}
              sort={sort}
              sortOptions={DOCUMENT_SORT_OPTIONS}
              onSortChange={setSort}
              sortLabel={`Sort by: ${DOCUMENT_SORT_OPTIONS[sort]}`}
            />

            {/* The page's one scroller, 8px wider than the column either side so the selected
              row's ring and shadow aren't clipped. */}
            <div className="-mx-2 -mt-1 min-h-0 flex-1 overflow-y-auto px-2 pb-5 pt-1">
              {uploading && (
                <p
                  role="status"
                  className="mb-4 flex items-center gap-3 rounded-lg border border-border-brand bg-surface-brand px-5 py-4 text-body-m text-text-secondary"
                >
                  <Spinner />
                  <span className="min-w-0 truncate">
                    Uploading and checking{' '}
                    <span className="font-semibold text-text-primary">{uploading}</span>
                  </span>
                </p>
              )}
              <DocumentList
                documents={visible}
                status={listStatus}
                hasAny={all.length > 0}
                view={view}
                selectedId={selected?.id}
                onSelect={setSelectedId}
                onRetry={() => void documents.refetch()}
                onReset={reset}
                onUpload={pick}
              />
            </div>
          </div>

          <div className="relative flex min-h-0 min-w-0 flex-col pb-5">
            {/* The folder art lives in the preview's empty states now (owner, toreview §253). */}
            <DocumentDetailPanel
              document={selected}
              status={detailStatus}
              hasAny={all.length > 0}
              onRetry={() => void documents.refetch()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
