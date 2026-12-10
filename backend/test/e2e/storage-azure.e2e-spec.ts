import { randomUUID } from 'crypto';
import { AzureBlobStorageProvider } from '../../src/modules/storage/azure-blob.provider';
import { StorageObjectNotFoundError } from '../../src/modules/storage/storage.interface';

/**
 * Runs against Azurite (or a real storage account) when TEST_AZURE_STORAGE_CONNECTION_STRING is set.
 * Skipped otherwise, so the default test run needs no cloud access and no secrets.
 */
const connectionString = process.env.TEST_AZURE_STORAGE_CONNECTION_STRING;
const describeAzure = connectionString ? describe : describe.skip;

describeAzure('AzureBlobStorageProvider (integration)', () => {
  const container = `test-${randomUUID().slice(0, 8)}`;
  const blobName = `${randomUUID()}.txt`;
  const data = Buffer.from('hello azure blob');

  const provider = () =>
    new AzureBlobStorageProvider({ connectionString, container, timeoutMs: 10_000 });

  it('creates the container, stores, reads and deletes an object', async () => {
    const storage = provider();
    await storage.put(blobName, data, 'text/plain');

    const stream = await storage.get(blobName);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
    expect(Buffer.concat(chunks).equals(data)).toBe(true);

    await storage.delete(blobName);
    await expect(storage.get(blobName)).rejects.toBeInstanceOf(StorageObjectNotFoundError);
  });

  it('treats an already existing container as success (second instance)', async () => {
    await expect(provider().ping()).resolves.toBeUndefined();
    await expect(
      provider().put(`${randomUUID()}.txt`, data, 'text/plain'),
    ).resolves.toBeUndefined();
  });
});
