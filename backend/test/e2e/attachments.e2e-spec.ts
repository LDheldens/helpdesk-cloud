import * as fs from 'fs/promises';
import * as path from 'path';
import request from 'supertest';
import { NestExpressApplication } from '@nestjs/platform-express';
import { UserRole } from '../../src/database/entities/enums';
import {
  addMember,
  api,
  bearer,
  createProject,
  createStaff,
  createTestApp,
  createTicketInProject,
  registerUser,
  resetDatabase,
} from './helpers';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(200, 1),
]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(100, 0x20)]);
const TEXT = Buffer.from('2026-01-10 08:00:00 ERROR disk almost full\n');
const UPLOAD_DIR = path.resolve(process.env.LOCAL_STORAGE_PATH ?? './data/test-uploads');

describe('Attachments (e2e, local storage)', () => {
  let app: NestExpressApplication;
  let server: Parameters<typeof request>[0];

  beforeAll(async () => {
    await resetDatabase();
    app = await createTestApp();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app?.close();
    await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
  });

  async function newTicket(owner: { token: string; id: string; email: string }): Promise<string> {
    const project = await createProject(server, owner);
    return createTicketInProject(server, owner, project.id);
  }

  it('uploads, lists and downloads a PNG with identical bytes', async () => {
    const owner = await registerUser(server, 'att-owner');
    const ticketId = await newTicket(owner);

    const upload = await api(server)
      .post(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(owner))
      .attach('file', PNG, { filename: 'captura.png', contentType: 'image/png' })
      .expect(201);
    expect(upload.body).toMatchObject({
      ticket_id: ticketId,
      original_filename: 'captura.png',
      content_type: 'image/png',
      size_bytes: PNG.length,
      uploaded_by: owner.id,
    });

    const list = await api(server)
      .get(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(owner))
      .expect(200);
    expect(list.body.meta.total).toBe(1);

    const download = await api(server)
      .get(`/api/v1/attachments/${upload.body.id as string}/download`)
      .set(bearer(owner))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(download.headers['content-type']).toBe('image/png');
    expect(download.headers['content-disposition']).toContain('captura.png');
    expect(Buffer.compare(download.body as Buffer, PNG)).toBe(0);
  });

  it('stores only a generated blob name on disk and in the database', async () => {
    const owner = await registerUser(server, 'att-disk');
    const ticketId = await newTicket(owner);
    const upload = await api(server)
      .post(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(owner))
      .attach('file', PDF, { filename: '../../etc/contrato.pdf', contentType: 'application/pdf' })
      .expect(201);

    expect(upload.body.original_filename).toBe('contrato.pdf');
    const files = await fs.readdir(UPLOAD_DIR);
    expect(files.some((name) => /^[a-f0-9-]{36}\.pdf$/.test(name))).toBe(true);
  });

  it('accepts a plain text log and rejects binary content pretending to be text', async () => {
    const owner = await registerUser(server, 'att-text');
    const ticketId = await newTicket(owner);
    await api(server)
      .post(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(owner))
      .attach('file', TEXT, { filename: 'app.log', contentType: 'text/plain' })
      .expect(201);
    await api(server)
      .post(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(owner))
      .attach('file', Buffer.from([0x00, 0x01, 0x02]), {
        filename: 'fake.txt',
        contentType: 'text/plain',
      })
      .expect(415);
  });

  it('rejects disallowed extensions, mismatched content-types and mismatched signatures', async () => {
    const owner = await registerUser(server, 'att-reject');
    const ticketId = await newTicket(owner);
    const url = `/api/v1/tickets/${ticketId}/attachments`;

    await api(server)
      .post(url)
      .set(bearer(owner))
      .attach('file', PNG, { filename: 'virus.exe', contentType: 'image/png' })
      .expect(415);
    await api(server)
      .post(url)
      .set(bearer(owner))
      .attach('file', PDF, { filename: 'doc.pdf', contentType: 'image/png' })
      .expect(415);
    await api(server)
      .post(url)
      .set(bearer(owner))
      .attach('file', TEXT, { filename: 'imagen.png', contentType: 'image/png' })
      .expect(415);
  });

  it('rejects requests without a file and empty files', async () => {
    const owner = await registerUser(server, 'att-empty');
    const ticketId = await newTicket(owner);
    await api(server)
      .post(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(owner))
      .expect(400);
    await api(server)
      .post(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(owner))
      .attach('file', Buffer.alloc(0), { filename: 'vacio.txt', contentType: 'text/plain' })
      .expect(400);
  });

  it('rejects files above MAX_UPLOAD_MB with 413', async () => {
    const owner = await registerUser(server, 'att-big');
    const ticketId = await newTicket(owner);
    const tooBig = Buffer.concat([PNG, Buffer.alloc(11 * 1024 * 1024)]);
    await api(server)
      .post(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(owner))
      .attach('file', tooBig, { filename: 'grande.png', contentType: 'image/png' })
      .expect(413);
  });

  it('enforces ticket permissions on upload, list and download', async () => {
    const owner = await registerUser(server, 'att-perm-owner');
    const stranger = await registerUser(server, 'att-perm-stranger');
    const agent = await createStaff(app, server, UserRole.AGENT, 'att-perm-agent');
    const project = await createProject(server, owner);
    await addMember(server, owner, project.id, agent.email, 'editor');
    const ticketId = await createTicketInProject(server, owner, project.id);

    await api(server)
      .post(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(stranger))
      .attach('file', PNG, { filename: 'x.png', contentType: 'image/png' })
      .expect(403);

    const upload = await api(server)
      .post(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(owner))
      .attach('file', PNG, { filename: 'y.png', contentType: 'image/png' })
      .expect(201);
    const attachmentId = upload.body.id as string;

    await api(server)
      .get(`/api/v1/tickets/${ticketId}/attachments`)
      .set(bearer(stranger))
      .expect(403);
    await api(server)
      .get(`/api/v1/attachments/${attachmentId}/download`)
      .set(bearer(stranger))
      .expect(403);
    await api(server)
      .get(`/api/v1/attachments/${attachmentId}/download`)
      .set(bearer(agent))
      .expect(200);
    await api(server).get(`/api/v1/attachments/${attachmentId}/download`).expect(401);
  });

  it('returns 404 for an unknown attachment', async () => {
    const owner = await registerUser(server, 'att-404');
    await api(server)
      .get('/api/v1/attachments/6f1c8f5e-0c4b-4c8e-9a3e-0d2c1b7a9e11/download')
      .set(bearer(owner))
      .expect(404);
  });
});
