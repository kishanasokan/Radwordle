import { createHash } from 'node:crypto';
import { HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import type { StorageSettings } from './settings';

/**
 * The image storage, Cloudflare R2. The bucket also holds the daily game's pictures, so this file can
 * only list and add. It has no way to delete, and it refuses every name outside a Featured Case folder.
 */
export interface ImageStore {
  /** The names of all files that start with `prefix`. */
  list(prefix: string): Promise<Set<string>>;
  /** Adds a new WebP file. It never replaces one. */
  add(key: string, body: Buffer): Promise<void>;
}

const FEATURED_KEY = /^featured\/c\d{3}-[a-z0-9]{6}\/(\d{2}-[a-z0-9-]+\/v\d+\/(\d{4}|thumb)|preview-v\d+)\.webp$/;
const FEATURED_FOLDER = /^featured\/c\d{3}-[a-z0-9]{6}\/$/;

export function createImageStore({ endpoint, bucket, accessKeyId, secretAccessKey }: StorageSettings): ImageStore {
  const client = new S3Client({
    region: 'auto',
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    maxAttempts: 5,
    // R2 doesn't take the streamed checksums that this library adds by default.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });

  return {
    async list(prefix) {
      if (!FEATURED_FOLDER.test(prefix)) throw new Error(`Refused to list "${prefix}": it isn't a Featured Case folder.`);
      const keys = new Set<string>();
      let ContinuationToken: string | undefined;
      do {
        const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken }));
        for (const { Key } of page.Contents ?? []) if (Key) keys.add(Key);
        ContinuationToken = page.NextContinuationToken;
      } while (ContinuationToken);
      return keys;
    },

    async add(key, body) {
      if (!FEATURED_KEY.test(key)) throw new Error(`Refused to upload "${key}": it isn't a Featured Case image.`);
      try {
        await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: key,
            Body: body,
            ContentType: 'image/webp',
            CacheControl: 'public, max-age=31536000, immutable',
            // The storage itself refuses when a file with this name exists.
            IfNoneMatch: '*',
          }),
        );
      } catch (error) {
        if (!(error instanceof S3ServiceException) || error.$metadata.httpStatusCode !== 412) throw error;
        // A repeated attempt finds its own file when only the answer to the first one was lost.
        const { ETag } = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        if (ETag?.replaceAll('"', '') !== createHash('md5').update(body).digest('hex')) {
          throw new Error(`${key} already exists with another image. Nothing was replaced.`);
        }
      }
    },
  };
}
