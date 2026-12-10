import { createReadStream } from 'fs';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Readable } from 'stream';
import {
  assertSafeBlobName,
  StorageKind,
  StorageObjectNotFoundError,
  StorageProvider,
} from './storage.interface';

/**
 * Development-only provider: stores objects in a local folder.
 * It breaks horizontal scaling (each container has its own disk), so the app warns in production.
 */
export class LocalStorageProvider implements StorageProvider {
  readonly kind: StorageKind = 'local';
  private readonly root: string;

  constructor(basePath: string) {
    this.root = path.resolve(basePath);
  }

  private resolve(blobName: string): string {
    assertSafeBlobName(blobName);
    return path.join(this.root, blobName);
  }

  async put(blobName: string, data: Buffer): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
    // 'wx' fails if the name already exists: blob names are unique UUIDs, so a clash is a bug.
    await fs.writeFile(this.resolve(blobName), data, { flag: 'wx' });
  }

  async get(blobName: string): Promise<Readable> {
    const file = this.resolve(blobName);
    try {
      await fs.access(file);
    } catch {
      throw new StorageObjectNotFoundError(blobName);
    }
    return createReadStream(file);
  }

  async delete(blobName: string): Promise<void> {
    await fs.rm(this.resolve(blobName), { force: true });
  }

  async ping(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
    await fs.access(this.root, fs.constants.W_OK);
  }
}
