import { careerDocumentListSchema, careerDocumentSchema, documentFileSchema } from '../../schemas/documents';
import type { DocumentsRepo } from '../types';
import { ApiError, type HttpClient } from './client';
import { poll, uploadFile, type FileUploader } from './uploads';

/** `DocumentsRepo` over `/api/v1/documents`: a file goes up like a resume's, then waits for its scan. */
export function createHttpDocumentsRepo(http: HttpClient, uploader: FileUploader): DocumentsRepo {
  const one = async (path: string, options?: Parameters<HttpClient['request']>[1]) => careerDocumentSchema.parse(await http.request(path, options));
  return {
    list: async () => careerDocumentListSchema.parse(await http.request('/documents')).data,
    async add(file, options = {}) {
      const upload = await uploadFile(http, uploader, 'document', file);
      const added = await one('/documents', { body: { uploadId: upload.id, ...options } });
      const done = await poll(() => one(`/documents/${added.id}`), (d) => d.status !== 'checking');
      if (done.status === 'failed') throw new ApiError('UNREADABLE_FILE', done.error ?? 'We couldn’t use this file. Try another one.', 422);
      return done;
    },
    update: (id, patch) => one(`/documents/${id}`, { method: 'PATCH', body: patch }),
    async remove(id) {
      await http.request(`/documents/${id}`, { method: 'DELETE' });
    },
    fileUrl: async (id, options) => documentFileSchema.parse(await http.request(`/documents/${id}/file${options?.download ? '?download=1' : ''}`)).url,
  };
}
