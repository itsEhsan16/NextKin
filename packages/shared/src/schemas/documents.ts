import { z } from 'zod';

import type { CareerDocument } from '../models/document';

/** The files a person keeps (audit M1; toreview §324): `/api/v1/documents`. */

export const DOCUMENT_KINDS = ['certificate', 'cover_letter', 'id_proof', 'resume', 'other'] as const;
export const DOCUMENT_FORMATS = ['pdf', 'docx', 'xlsx', 'jpg', 'png', 'txt'] as const;

export const careerDocumentSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(DOCUMENT_KINDS),
  format: z.enum(DOCUMENT_FORMATS),
  sizeBytes: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
  status: z.enum(['checking', 'ready', 'failed']).optional(),
  /** Plain language, when the file was refused. */
  error: z.string().optional(),
  readable: z.boolean().optional(),
}) satisfies z.ZodType<CareerDocument>;
export const careerDocumentListSchema = z.object({ data: z.array(careerDocumentSchema) });

const title = z.string().trim().min(1).max(200);
export const addDocumentSchema = z
  .object({ uploadId: z.string().max(100), title: title.optional(), kind: z.enum(DOCUMENT_KINDS).optional(), inLibrary: z.boolean().optional() })
  .strict();
export const editDocumentSchema = z.object({ title: title.optional(), kind: z.enum(DOCUMENT_KINDS).optional() }).strict();
export const documentFileSchema = z.object({ url: z.string() });
