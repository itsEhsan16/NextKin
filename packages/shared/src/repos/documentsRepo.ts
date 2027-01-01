import { newId, simulate } from '../mock';
import type { CareerDocument, CareerDocumentFormat } from '../models';

import { clone, type MockStore } from './state';
import type { DocumentsRepo } from './types';

const byUpdatedDesc = (a: CareerDocument, b: CareerDocument): number =>
  b.updatedAt.localeCompare(a.updatedAt);

const formatOf = (name: string): CareerDocumentFormat => {
  const ext = name.toLowerCase().split('.').pop();
  return ext === 'docx' || ext === 'png' || ext === 'txt' ? ext : ext === 'jpg' || ext === 'jpeg' ? 'jpg' : 'pdf';
};

/** The candidate's own files (Figma 286:2026). The mock keeps a file's card, never its bytes. */
export function createMockDocumentsRepo(store: MockStore): DocumentsRepo {
  const find = (id: string) => {
    const found = store.state.documents.find((document) => document.id === id);
    if (!found) throw new Error('No such document.');
    return found;
  };
  return {
    list: () =>
      simulate(() => clone([...store.state.documents].sort(byUpdatedDesc)), {
        empty: () => [],
      }),
    add: (file, options = {}) =>
      simulate(() => {
        const now = new Date().toISOString();
        const added: CareerDocument = {
          id: newId('doc'),
          title: options.title ?? file.name.replace(/\.[^.]+$/, ''),
          kind: options.kind ?? 'other',
          format: formatOf(file.name),
          sizeBytes: file.size ?? 0,
          createdAt: now,
          updatedAt: now,
          status: 'ready',
          readable: !/\.(png|jpe?g)$/i.test(file.name),
        };
        if (options.inLibrary !== false) store.state.documents.push(added);
        return clone(added);
      }),
    update: (id, patch) =>
      simulate(() => clone(Object.assign(find(id), patch, { updatedAt: new Date().toISOString() }))),
    remove: (id) =>
      simulate(() => {
        store.state.documents = store.state.documents.filter((document) => document.id !== id);
      }),
    fileUrl: (id) => simulate(() => find(id).imageUrl ?? 'about:blank'),
  };
}
