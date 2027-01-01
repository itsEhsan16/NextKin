import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { CareerDocument, CareerDocumentKind, JdFile } from '../models';
import { repos } from '../repos';

import { qk } from './keys';

/** The candidate's own files (Figma 286:2026), newest first, in one call. */
export function useDocuments() {
  return useQuery({
    queryKey: qk.documents.list(),
    queryFn: () => repos.documents.list(),
  });
}

/** Uploads a file, waits for its check, and puts it at the top of the list (audit M1). */
export function useAddDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, kind }: { file: JdFile; kind?: CareerDocumentKind }) =>
      repos.documents.add(file, kind ? { kind } : {}),
    onSuccess: (added) => {
      queryClient.setQueryData<CareerDocument[]>(qk.documents.list(), (old) =>
        old ? [added, ...old.filter((document) => document.id !== added.id)] : old,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: qk.documents.all }),
  });
}

export function useEditDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: { id: string; title?: string; kind?: CareerDocumentKind }) =>
      repos.documents.update(id, patch),
    onSuccess: (edited) => {
      queryClient.setQueryData<CareerDocument[]>(qk.documents.list(), (old) =>
        old?.map((document) => (document.id === edited.id ? edited : document)),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: qk.documents.all }),
  });
}

/** Gone for good, file included; it leaves the list once the server says so. */
export function useRemoveDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => repos.documents.remove(id),
    onSuccess: (_data, id) => {
      queryClient.setQueryData<CareerDocument[]>(qk.documents.list(), (old) =>
        old?.filter((document) => document.id !== id),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: qk.documents.all }),
  });
}

/** An image file's own picture. The link is short-lived, so it is asked for again after minutes. */
export function useDocumentImage(document: Pick<CareerDocument, 'id' | 'format' | 'status'>) {
  return useQuery({
    queryKey: qk.documents.file(document.id),
    queryFn: () => repos.documents.fileUrl(document.id),
    enabled:
      (document.format === 'jpg' || document.format === 'png') &&
      (document.status ?? 'ready') === 'ready',
    staleTime: 4 * 60_000,
  });
}
