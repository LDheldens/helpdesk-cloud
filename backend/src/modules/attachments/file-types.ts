/**
 * Allowed attachment types. A file must pass ALL checks:
 *  1. extension in this table,
 *  2. multipart content-type in the extension's list,
 *  3. leading bytes ("magic numbers") matching the format, for binary formats.
 * Text formats have no signature, so they must not contain NUL bytes.
 */
export interface FileTypeRule {
  mimeTypes: string[];
  signature?: number[];
  text?: boolean;
}

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];

export const ALLOWED_FILE_TYPES: Readonly<Record<string, FileTypeRule>> = {
  png: { mimeTypes: ['image/png'], signature: [0x89, 0x50, 0x4e, 0x47] },
  jpg: { mimeTypes: ['image/jpeg'], signature: [0xff, 0xd8, 0xff] },
  pdf: { mimeTypes: ['application/pdf'], signature: [0x25, 0x50, 0x44, 0x46] },
  txt: { mimeTypes: ['text/plain', 'application/octet-stream'], text: true },
  log: { mimeTypes: ['text/plain', 'application/octet-stream'], text: true },
  docx: {
    mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    signature: ZIP_SIGNATURE,
  },
  xlsx: {
    mimeTypes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    signature: ZIP_SIGNATURE,
  },
};

export function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot < 0 ? '' : filename.slice(dot + 1).toLowerCase();
}

/** True when the buffer starts with the expected signature (or the rule is a text rule without NUL bytes). */
export function matchesSignature(data: Buffer, rule: FileTypeRule): boolean {
  if (rule.text) {
    return !data.subarray(0, 4096).includes(0x00);
  }
  if (!rule.signature) {
    return true;
  }
  return rule.signature.every((byte, index) => data[index] === byte);
}
