import { extensionOf, matchesSignature, ALLOWED_FILE_TYPES } from './file-types';
import { sanitizeFilename } from './attachments.service';

describe('attachment file rules', () => {
  it('reads the lower-cased extension', () => {
    expect(extensionOf('Reporte.FINAL.XLSX')).toBe('xlsx');
    expect(extensionOf('sin-extension')).toBe('');
  });

  it('checks binary signatures', () => {
    expect(
      matchesSignature(Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]), ALLOWED_FILE_TYPES.pdf),
    ).toBe(true);
    expect(matchesSignature(Buffer.from('<html>'), ALLOWED_FILE_TYPES.pdf)).toBe(false);
    expect(matchesSignature(Buffer.from([0x50, 0x4b, 0x03, 0x04]), ALLOWED_FILE_TYPES.docx)).toBe(
      true,
    );
  });

  it('accepts text without NUL bytes only', () => {
    expect(matchesSignature(Buffer.from('línea de log\n'), ALLOWED_FILE_TYPES.log)).toBe(true);
    expect(matchesSignature(Buffer.from([0x41, 0x00, 0x42]), ALLOWED_FILE_TYPES.txt)).toBe(false);
  });

  it('keeps only a safe display name', () => {
    expect(sanitizeFilename('../../etc/passwd.txt')).toBe('passwd.txt');
    expect(sanitizeFilename('C:\\temp\\nota.pdf')).toBe('nota.pdf');
    expect(sanitizeFilename('   ')).toBe('file');
    expect(sanitizeFilename('a\u0000b.txt')).toBe('ab.txt');
  });
});
