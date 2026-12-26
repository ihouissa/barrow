import type { Readable } from 'node:stream';
import {
  CopyObjectCommand,
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { Config } from '../config.js';

export interface Storage {
  ensureBuckets(): Promise<void>;
  putFile(key: string, body: Buffer, contentType: string): Promise<void>;
  getFile(key: string): Promise<Buffer>;
  /** Read as it goes, all of it or a part. For videos, which must not sit in memory for every viewer. */
  openFile(key: string, part?: { start: number; end: number }): Promise<Readable>;
  copyFile(from: string, to: string): Promise<void>;
  deleteFile(key: string): Promise<void>;
  deleteFilePrefix(prefix: string): Promise<number>;
  /** Write an audit batch with COMPLIANCE-mode object lock until `retainUntil`. */
  putAuditArchive(key: string, body: Buffer, retainUntil: Date): Promise<{ versionId: string | null }>;
  ping(): Promise<boolean>;
}

export function createS3Storage(c: Config): Storage {
  const s3 = new S3Client({
    endpoint: c.S3_ENDPOINT,
    region: c.S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: c.S3_ACCESS_KEY, secretAccessKey: c.S3_SECRET_KEY },
  });
  const exists = async (Bucket: string) => {
    try {
      await s3.send(new HeadBucketCommand({ Bucket }));
      return true;
    } catch {
      return false;
    }
  };
  return {
    async ensureBuckets() {
      if (!(await exists(c.PHOTOS_BUCKET))) await s3.send(new CreateBucketCommand({ Bucket: c.PHOTOS_BUCKET }));
      // Object lock can only be enabled at bucket creation; it also turns on versioning.
      if (!(await exists(c.AUDIT_BUCKET))) await s3.send(new CreateBucketCommand({ Bucket: c.AUDIT_BUCKET, ObjectLockEnabledForBucket: true }));
    },
    async putFile(key, body, contentType) {
      await s3.send(new PutObjectCommand({ Bucket: c.PHOTOS_BUCKET, Key: key, Body: body, ContentType: contentType }));
    },
    async getFile(key) {
      const r = await s3.send(new GetObjectCommand({ Bucket: c.PHOTOS_BUCKET, Key: key }));
      return Buffer.from(await r.Body!.transformToByteArray());
    },
    async openFile(key, part) {
      const r = await s3.send(new GetObjectCommand({ Bucket: c.PHOTOS_BUCKET, Key: key, Range: part && `bytes=${part.start}-${part.end}` }));
      return r.Body as Readable;
    },
    async copyFile(from, to) {
      await s3.send(new CopyObjectCommand({ Bucket: c.PHOTOS_BUCKET, CopySource: `${c.PHOTOS_BUCKET}/${from}`, Key: to }));
    },
    async deleteFile(key) {
      await s3.send(new DeleteObjectCommand({ Bucket: c.PHOTOS_BUCKET, Key: key }));
    },
    async deleteFilePrefix(prefix) {
      let n = 0;
      let token: string | undefined;
      do {
        const l = await s3.send(new ListObjectsV2Command({ Bucket: c.PHOTOS_BUCKET, Prefix: prefix, ContinuationToken: token }));
        for (const o of l.Contents ?? []) {
          await s3.send(new DeleteObjectCommand({ Bucket: c.PHOTOS_BUCKET, Key: o.Key! }));
          n++;
        }
        token = l.NextContinuationToken;
      } while (token);
      return n;
    },
    async putAuditArchive(key, body, retainUntil) {
      const r = await s3.send(
        new PutObjectCommand({
          Bucket: c.AUDIT_BUCKET,
          Key: key,
          Body: body,
          ContentType: 'application/x-ndjson',
          ObjectLockMode: 'COMPLIANCE',
          ObjectLockRetainUntilDate: retainUntil,
        }),
      );
      return { versionId: r.VersionId ?? null };
    },
    async ping() {
      return exists(c.PHOTOS_BUCKET);
    },
  };
}
