import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { UserRole } from '../../src/database/entities/enums';
import {
  addMember,
  api,
  bearer,
  createProject,
  createStaff,
  createTestApp,
  createTicketInProject,
  login,
  registerUser,
  resetDatabase,
  ticketPayload,
  uniqueEmail,
} from './helpers';

const HOUR_MS = 60 * 60 * 1000;

describe('HelpDesk API (e2e, real PostgreSQL)', () => {
  let app: NestExpressApplication;
  let server: Parameters<typeof request>[0];

  beforeAll(async () => {
    await resetDatabase();
    app = await createTestApp();
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('authentication', () => {
    it('registers a user with role "user" and never returns the password hash', async () => {
      const email = uniqueEmail('reg');
      const res = await api(server)
        .post('/api/v1/auth/register')
        .send({ email, full_name: 'Registro Válido', password: 'Password123!' })
        .expect(201);
      expect(res.body).toMatchObject({ email, role: 'user', is_active: true });
      expect(res.body).not.toHaveProperty('password_hash');
    });

    it('rejects an attempt to self-assign a role during registration', async () => {
      const res = await api(server)
        .post('/api/v1/auth/register')
        .send({
          email: uniqueEmail('evil'),
          full_name: 'Intruso',
          password: 'Password123!',
          role: 'admin',
        })
        .expect(400);
      expect(res.body.message).toEqual(expect.arrayContaining([expect.stringContaining('role')]));
    });

    it('returns 409 for a duplicated email, regardless of letter case', async () => {
      const email = uniqueEmail('dup');
      await api(server)
        .post('/api/v1/auth/register')
        .send({ email, full_name: 'Uno', password: 'Password123!' })
        .expect(201);
      const res = await api(server)
        .post('/api/v1/auth/register')
        .send({ email: email.toUpperCase(), full_name: 'Dos', password: 'Password123!' })
        .expect(409);
      expect(res.body).toMatchObject({ statusCode: 409, path: '/api/v1/auth/register' });
    });

    it('returns 401 with the same message for a wrong password and an unknown email', async () => {
      const email = uniqueEmail('login');
      await api(server)
        .post('/api/v1/auth/register')
        .send({ email, full_name: 'Login', password: 'Password123!' })
        .expect(201);
      const wrongPassword = await api(server)
        .post('/api/v1/auth/login')
        .send({ email, password: 'Incorrecta999' })
        .expect(401);
      const unknown = await api(server)
        .post('/api/v1/auth/login')
        .send({ email: uniqueEmail('nobody'), password: 'Password123!' })
        .expect(401);
      expect(wrongPassword.body.message).toBe(unknown.body.message);
    });

    it('protects routes without a token and accepts a valid one', async () => {
      await api(server).get('/api/v1/projects').expect(401);
      const session = await registerUser(server, 'protected');
      await api(server).get('/api/v1/projects').set(bearer(session)).expect(200);
    });

    it('rejects a tampered token', async () => {
      const session = await registerUser(server, 'tamper');
      const [header, payload] = session.token.split('.');
      const forged = `${header}.${payload}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
      await api(server).get('/api/v1/auth/me').set('Authorization', `Bearer ${forged}`).expect(401);
    });
  });

  describe('tickets inside a project', () => {
    it('creates a ticket with SLA = created_at + 4 h for high priority', async () => {
      const owner = await registerUser(server, 'ticket');
      const project = await createProject(server, owner);
      const res = await api(server)
        .post(`/api/v1/projects/${project.id}/tickets`)
        .set(bearer(owner))
        .send(ticketPayload())
        .expect(201);

      expect(res.body).toMatchObject({
        project_id: project.id,
        status: 'open',
        priority: 'high',
        category: 'red',
        created_by: owner.id,
        assigned_to: null,
        sla_breached: false,
      });
      const slaMs =
        new Date(res.body.sla_due_at).getTime() - new Date(res.body.created_at).getTime();
      expect(slaMs).toBe(4 * HOUR_MS);
    });

    it('accepts an initial status for quick-add columns and rejects unknown fields', async () => {
      const owner = await registerUser(server, 'quick');
      const project = await createProject(server, owner);
      const res = await api(server)
        .post(`/api/v1/projects/${project.id}/tickets`)
        .set(bearer(owner))
        .send(ticketPayload({ status: 'in_progress' }))
        .expect(201);
      expect(res.body.status).toBe('in_progress');

      await api(server)
        .post(`/api/v1/projects/${project.id}/tickets`)
        .set(bearer(owner))
        .send(ticketPayload({ foo: 'bar' }))
        .expect(400);
      await api(server)
        .post(`/api/v1/projects/${project.id}/tickets`)
        .set(bearer(owner))
        .send(ticketPayload({ category: 'magia' }))
        .expect(400);
    });

    it('lets every member see all cards of the project, but blocks non-members', async () => {
      const owner = await registerUser(server, 'owner');
      const collaborator = await registerUser(server, 'collab');
      const stranger = await registerUser(server, 'stranger');
      const project = await createProject(server, owner);
      await addMember(server, owner, project.id, collaborator.email, 'viewer');
      const ticketId = await createTicketInProject(server, owner, project.id);

      await api(server).get(`/api/v1/tickets/${ticketId}`).set(bearer(owner)).expect(200);
      await api(server).get(`/api/v1/tickets/${ticketId}`).set(bearer(collaborator)).expect(200);
      await api(server).get(`/api/v1/tickets/${ticketId}`).set(bearer(stranger)).expect(403);
      await api(server)
        .get(`/api/v1/projects/${project.id}/board`)
        .set(bearer(stranger))
        .expect(403);
      await api(server)
        .get(`/api/v1/projects/${project.id}/tickets`)
        .set(bearer(stranger))
        .expect(403);
    });

    it('paginates and filters the project cards', async () => {
      const owner = await registerUser(server, 'paging');
      const project = await createProject(server, owner);
      await createTicketInProject(server, owner, project.id, { priority: 'low' });
      await createTicketInProject(server, owner, project.id, { priority: 'low' });
      await createTicketInProject(server, owner, project.id, {
        priority: 'high',
        category: 'software',
      });

      const page1 = await api(server)
        .get(`/api/v1/projects/${project.id}/tickets?page=1&limit=2`)
        .set(bearer(owner))
        .expect(200);
      expect(page1.body.data).toHaveLength(2);
      expect(page1.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

      const page2 = await api(server)
        .get(`/api/v1/projects/${project.id}/tickets?page=2&limit=2`)
        .set(bearer(owner))
        .expect(200);
      expect(page2.body.data).toHaveLength(1);

      const high = await api(server)
        .get(`/api/v1/projects/${project.id}/tickets?priority=high`)
        .set(bearer(owner))
        .expect(200);
      expect(high.body.meta.total).toBe(1);
      const search = await api(server)
        .get(`/api/v1/projects/${project.id}/tickets?q=Equipo`)
        .set(bearer(owner))
        .expect(200);
      expect(search.body.meta.total).toBe(3);
      await api(server)
        .get(`/api/v1/projects/${project.id}/tickets?limit=500`)
        .set(bearer(owner))
        .expect(400);
    });

    it('forbids viewers from changing cards, while editors can move them', async () => {
      const owner = await registerUser(server, 'owner-move');
      const viewer = await registerUser(server, 'viewer-move');
      const editor = await registerUser(server, 'editor-move');
      const project = await createProject(server, owner);
      await addMember(server, owner, project.id, viewer.email, 'viewer');
      await addMember(server, owner, project.id, editor.email, 'editor');
      const ticketId = await createTicketInProject(server, owner, project.id);
      const url = `/api/v1/tickets/${ticketId}`;

      await api(server).patch(url).set(bearer(viewer)).send({ status: 'closed' }).expect(403);
      const moved = await api(server)
        .patch(url)
        .set(bearer(editor))
        .send({ status: 'in_progress' })
        .expect(200);
      expect(moved.body.status).toBe('in_progress');
      await api(server)
        .patch(url)
        .set(bearer(viewer))
        .send({ title: 'No puede editar' })
        .expect(403);
    });

    it('only accepts an assignee that belongs to the project', async () => {
      const owner = await registerUser(server, 'assign');
      const editor = await registerUser(server, 'assign-editor');
      const outsider = await registerUser(server, 'assign-outsider');
      const project = await createProject(server, owner);
      await addMember(server, owner, project.id, editor.email, 'editor');
      const ticketId = await createTicketInProject(server, owner, project.id);
      const url = `/api/v1/tickets/${ticketId}`;

      await api(server)
        .patch(url)
        .set(bearer(owner))
        .send({ assigned_to: outsider.id })
        .expect(400);
      const res = await api(server)
        .patch(url)
        .set(bearer(editor))
        .send({ status: 'resolved', assigned_to: editor.id })
        .expect(200);
      expect(res.body).toMatchObject({ status: 'resolved', assigned_to: editor.id });
      expect(res.body.assignee).toMatchObject({ id: editor.id });
      const unassigned = await api(server)
        .patch(url)
        .set(bearer(editor))
        .send({ assigned_to: null })
        .expect(200);
      expect(unassigned.body.assigned_to).toBeNull();
    });

    it('recomputes the SLA deadline when the priority changes', async () => {
      const owner = await registerUser(server, 'sla');
      const project = await createProject(server, owner);
      const ticketId = await createTicketInProject(server, owner, project.id, { priority: 'low' });
      const res = await api(server)
        .patch(`/api/v1/tickets/${ticketId}`)
        .set(bearer(owner))
        .send({ priority: 'medium' })
        .expect(200);
      const slaMs =
        new Date(res.body.sla_due_at).getTime() - new Date(res.body.created_at).getTime();
      expect(slaMs).toBe(24 * HOUR_MS);
    });

    it('returns 404 for an unknown ticket and 400 for a malformed id', async () => {
      const user = await registerUser(server, 'missing');
      await api(server)
        .get('/api/v1/tickets/6f1c8f5e-0c4b-4c8e-9a3e-0d2c1b7a9e11')
        .set(bearer(user))
        .expect(404);
      await api(server).get('/api/v1/tickets/not-a-uuid').set(bearer(user)).expect(400);
    });
  });

  describe('comments', () => {
    it('lets members comment and blocks non-members', async () => {
      const owner = await registerUser(server, 'commenter');
      const member = await registerUser(server, 'member-comment');
      const stranger = await registerUser(server, 'outsider');
      const project = await createProject(server, owner);
      await addMember(server, owner, project.id, member.email, 'viewer');
      const ticketId = await createTicketInProject(server, owner, project.id);
      const url = `/api/v1/tickets/${ticketId}/comments`;

      const comment = await api(server)
        .post(url)
        .set(bearer(owner))
        .send({ body: '¿Hay novedades?' })
        .expect(201);
      expect(comment.body).toMatchObject({
        kind: 'user',
        author_id: owner.id,
        author: { id: owner.id },
      });

      await api(server)
        .post(url)
        .set(bearer(member))
        .send({ body: 'Estamos revisando.' })
        .expect(201);
      await api(server).post(url).set(bearer(stranger)).send({ body: 'Intruso' }).expect(403);
      await api(server).get(url).set(bearer(stranger)).expect(403);

      const list = await api(server).get(url).set(bearer(owner)).expect(200);
      expect(list.body.meta.total).toBe(2);
      expect(list.body.data[0].body).toBe('¿Hay novedades?');
    });

    it('rejects empty comments', async () => {
      const owner = await registerUser(server, 'empty');
      const project = await createProject(server, owner);
      const ticketId = await createTicketInProject(server, owner, project.id);
      await api(server)
        .post(`/api/v1/tickets/${ticketId}/comments`)
        .set(bearer(owner))
        .send({ body: '   ' })
        .expect(400);
    });
  });

  describe('administration', () => {
    it('restricts user management to admins', async () => {
      const user = await registerUser(server, 'nonadmin');
      const agent = await createStaff(app, server, UserRole.AGENT, 'nonadmin-agent');
      await api(server).get('/api/v1/users').set(bearer(user)).expect(403);
      await api(server).get('/api/v1/users').set(bearer(agent)).expect(403);
    });

    it('lets an admin change roles and deactivate accounts, and enforces it immediately', async () => {
      const admin = await createStaff(app, server, UserRole.ADMIN, 'boss');
      const target = await registerUser(server, 'target');

      const list = await api(server).get('/api/v1/users?limit=100').set(bearer(admin)).expect(200);
      expect(list.body.data.some((u: { id: string }) => u.id === target.id)).toBe(true);

      await api(server)
        .patch(`/api/v1/users/${target.id}`)
        .set(bearer(admin))
        .send({ role: 'agent' })
        .expect(200);
      const promoted = await login(server, target.email);
      expect(promoted.id).toBe(target.id);

      await api(server)
        .patch(`/api/v1/users/${target.id}`)
        .set(bearer(admin))
        .send({ is_active: false })
        .expect(200);
      await api(server).get('/api/v1/auth/me').set(bearer(target)).expect(401);
    });

    it('prevents an admin from deactivating their own account', async () => {
      const admin = await createStaff(app, server, UserRole.ADMIN, 'selfdeact');
      await api(server)
        .patch(`/api/v1/users/${admin.id}`)
        .set(bearer(admin))
        .send({ is_active: false })
        .expect(400);
    });
  });

  describe('HTTP contract', () => {
    it('returns the uniform error body', async () => {
      const res = await api(server)
        .get('/api/v1/tickets/6f1c8f5e-0c4b-4c8e-9a3e-0d2c1b7a9e11')
        .expect(401);
      expect(res.body).toEqual({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Unauthorized',
        path: '/api/v1/tickets/6f1c8f5e-0c4b-4c8e-9a3e-0d2c1b7a9e11',
        timestamp: expect.any(String),
      });
    });

    it('sends basic security headers and exposes the OpenAPI document', async () => {
      const res = await api(server).get('/api/v1/auth/me').expect(401);
      expect(res.headers['x-content-type-options']).toBe('nosniff');

      const docs = await api(server).get('/api/docs-json').expect(200);
      expect(docs.body.paths).toHaveProperty('/api/v1/projects');
      expect(docs.body.paths).toHaveProperty('/api/v1/projects/{projectId}/board');
    });
  });
});
