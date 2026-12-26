import { randomUUID } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { PHOTO_LIMITS, uuid } from '@barrow/shared';
import { AppError } from '../errors.js';

/** Read one uploaded file and the id the phone gave it. The id field comes before the file. */
export async function readUpload(req: FastifyRequest, idField: string, maxBytes: number = PHOTO_LIMITS.maxBytes): Promise<{ raw: Buffer; clientId: string; name?: string }> {
  const tooLarge = () => new AppError(413, 'file_too_large', `Files are limited to ${maxBytes / 1024 / 1024} MB`);
  try {
    const file = await req.file({ limits: { fileSize: maxBytes } });
    if (!file) throw new AppError(400, 'file_required', 'Send the file as multipart field "file"');
    const raw = await file.toBuffer();
    if (file.file.truncated) throw tooLarge();
    const id = (file.fields[idField] as { value?: string } | undefined)?.value;
    return { raw, clientId: id && uuid.safeParse(id).success ? id : randomUUID(), name: file.filename };
  } catch (e) {
    if (e instanceof AppError) throw e;
    if ((e as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') throw tooLarge();
    // The phone lost its connection half way, or sent something broken.
    throw new AppError(400, 'malformed_upload', 'The upload could not be read as multipart/form-data');
  }
}
