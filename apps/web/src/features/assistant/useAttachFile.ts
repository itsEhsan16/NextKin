import type { AssistantAttachment } from '@nextkin/shared/models';
import { repos } from '@nextkin/shared/repos';
import { useEffect, useRef, useState } from 'react';

import { showToast } from '@/lib/toast';

import { FILE_MAX_BYTES, fileAttachment, isAcceptedFile } from './assistantLibrary';

/**
 * A file from the computer, attached to a message (audit H10): uploaded, checked and read before the
 * message can go, so an answer is never about a file the assistant hasn't seen. It stays out of
 * Documents. Taking it off while it is read simply drops what comes back.
 */
export function useAttachFile(onReady: (attachment: AssistantAttachment) => void) {
  const [name, setName] = useState<string | null>(null);
  const run = useRef(0);
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  });
  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  const attach = async (file: File) => {
    if (!isAcceptedFile(file)) {
      showToast('Attach a PDF or DOCX file.', { tone: 'error' });
      return;
    }
    if (file.size > FILE_MAX_BYTES) {
      showToast('That file is larger than 10 MB.', { tone: 'error' });
      return;
    }
    const mine = (run.current += 1);
    setName(file.name);
    const uri = URL.createObjectURL(file);
    try {
      const document = await repos.documents.add(
        { uri, name: file.name, size: file.size, ...(file.type ? { mimeType: file.type } : {}) },
        { inLibrary: false },
      );
      if (run.current !== mine) return;
      if (document.readable === false)
        showToast('We couldn’t find any text in that file. Try one with selectable text.', {
          tone: 'error',
        });
      else ready.current(fileAttachment(document));
    } catch (error) {
      if (run.current !== mine) return;
      showToast(
        error instanceof Error && 'code' in error && error.code === 'UNREADABLE_FILE'
          ? error.message
          : 'We couldn’t upload that file. Try again.',
        { tone: 'error' },
      );
    } finally {
      URL.revokeObjectURL(uri);
      if (run.current === mine) setName(null);
    }
  };

  const reading = name
    ? {
        name,
        onCancel: () => {
          run.current += 1;
          setName(null);
        },
      }
    : undefined;
  return { attach: (file: File) => void attach(file), reading };
}
