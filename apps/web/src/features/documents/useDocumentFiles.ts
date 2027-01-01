'use client';

import type { CareerDocument } from '@nextkin/shared/models';
import { useAddDocument } from '@nextkin/shared/queries';
import { repos } from '@nextkin/shared/repos';
import { UPLOAD_TYPES } from '@nextkin/shared/schemas/uploads';
import { useState } from 'react';

import { showToast } from '@/lib/toast';

export const DOCUMENT_ACCEPT = '.pdf,.docx,.txt,.jpg,.jpeg,.png';
const MAX_BYTES = 10 * 1024 * 1024;
const NAMED = /\.(pdf|docx|txt|jpe?g|png)$/i;

/** One file at a time: uploaded, checked for viruses and read before it joins the list. */
export function useUploadDocument(onAdded: (document: CareerDocument) => void) {
  const add = useAddDocument();
  const [name, setName] = useState<string | null>(null);

  const upload = async (file: File) => {
    if (!NAMED.test(file.name) && !UPLOAD_TYPES.document.includes(file.type)) {
      showToast('Choose a PDF, Word, text, JPG or PNG file.', { tone: 'error' });
      return;
    }
    if (file.size > MAX_BYTES) {
      showToast('That file is larger than 10 MB.', { tone: 'error' });
      return;
    }
    setName(file.name);
    const uri = URL.createObjectURL(file);
    try {
      const added = await add.mutateAsync({
        file: {
          uri,
          name: file.name,
          size: file.size,
          ...(file.type ? { mimeType: file.type } : {}),
        },
      });
      showToast(`Added “${added.title}”.`, { tone: 'success' });
      onAdded(added);
    } catch (error) {
      // The server's own words when it refused the file: a virus, a broken file, a full library.
      const said =
        error instanceof Error &&
        'code' in error &&
        (error.code === 'UNREADABLE_FILE' || error.code === 'CONFLICT');
      showToast(said ? error.message : 'We couldn’t upload that file. Try again.', {
        tone: 'error',
      });
    } finally {
      URL.revokeObjectURL(uri);
      setName(null);
    }
  };

  return { upload: (file: File) => void upload(file), uploading: name };
}

/**
 * Opens or saves the file itself through a short-lived link. Opening takes its tab inside the
 * click, before the link is known, or the browser blocks it as a pop-up.
 */
export function useDocumentFile(document: CareerDocument) {
  const [busy, setBusy] = useState(false);

  const run = async (download: boolean) => {
    const tab = download ? null : window.open('', '_blank');
    if (tab) tab.opener = null;
    setBusy(true);
    try {
      const url = await repos.documents.fileUrl(document.id, { download });
      if (tab) tab.location.href = url;
      else window.location.assign(url);
    } catch {
      tab?.close();
      showToast('We couldn’t get that file. Try again.', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return { busy, open: () => void run(false), download: () => void run(true) };
}
