import { DefaultAzureCredential } from '@azure/identity';
import { BlobServiceClient, ContainerClient } from '@azure/storage-blob';
import { Readable } from 'stream';
import {
  assertSafeBlobName,
  StorageKind,
  StorageObjectNotFoundError,
  StorageProvider,
} from './storage.interface';

export interface AzureBlobOptions {
  connectionString?: string;
  accountUrl?: string;
  container: string;
  timeoutMs: number;
}

const CONTAINER_ALREADY_EXISTS = 'ContainerAlreadyExists';

/**
 * Azure Blob Storage provider.
 * Auth: connection string when provided, otherwise DefaultAzureCredential (Managed Identity in Azure).
 * Retries are owned by ResilientStorage, so the SDK's own retry policy is limited to one attempt.
 */
export class AzureBlobStorageProvider implements StorageProvider {
  readonly kind: StorageKind = 'azure_blob';
  private readonly container: ContainerClient;
  private readonly timeoutMs: number;
  private containerReady: Promise<void> | null = null;

  constructor(options: AzureBlobOptions) {
    this.timeoutMs = options.timeoutMs;
    const clientOptions = { retryOptions: { maxTries: 1 } };
    const service = options.connectionString
      ? BlobServiceClient.fromConnectionString(options.connectionString, clientOptions)
      : new BlobServiceClient(
          requireAccountUrl(options.accountUrl),
          new DefaultAzureCredential(),
          clientOptions,
        );
    this.container = service.getContainerClient(options.container);
  }

  private timeout(): AbortSignal {
    return AbortSignal.timeout(this.timeoutMs);
  }

  /** Creates the container once; a concurrent or earlier creation ("already exists") is success. */
  private ensureContainer(): Promise<void> {
    this.containerReady ??= this.container
      .create({ abortSignal: this.timeout() })
      .then(() => undefined)
      .catch((error: unknown) => {
        if (isAzureError(error, CONTAINER_ALREADY_EXISTS)) return undefined;
        throw error;
      })
      .catch((error: unknown) => {
        this.containerReady = null; // allow a later retry
        throw error;
      });
    return this.containerReady;
  }

  async put(blobName: string, data: Buffer, contentType: string): Promise<void> {
    assertSafeBlobName(blobName);
    await this.ensureContainer();
    await this.container.getBlockBlobClient(blobName).uploadData(data, {
      blobHTTPHeaders: { blobContentType: contentType },
      abortSignal: this.timeout(),
    });
  }

  async get(blobName: string): Promise<Readable> {
    assertSafeBlobName(blobName);
    try {
      const response = await this.container
        .getBlobClient(blobName)
        .download(0, undefined, { abortSignal: this.timeout() });
      if (!response.readableStreamBody) {
        throw new StorageObjectNotFoundError(blobName);
      }
      return response.readableStreamBody as Readable;
    } catch (error) {
      if (isAzureError(error, 'BlobNotFound')) {
        throw new StorageObjectNotFoundError(blobName);
      }
      throw error;
    }
  }

  async delete(blobName: string): Promise<void> {
    assertSafeBlobName(blobName);
    await this.container.getBlobClient(blobName).deleteIfExists({ abortSignal: this.timeout() });
  }

  async ping(): Promise<void> {
    await this.container.getProperties({ abortSignal: this.timeout() });
  }
}

function requireAccountUrl(url: string | undefined): string {
  if (!url) {
    throw new Error('AZURE_STORAGE_ACCOUNT_URL is required when no connection string is set');
  }
  return url;
}

function isAzureError(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === code;
}
