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
  registerUser,
  resetDatabase,
} from './helpers';

describe('Projects, membership and board (e2e)', () => {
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

  it('creates a project and makes the creator its owner', async () => {
    const user = await registerUser(server, 'proj-owner');
    const project = await createProject(server, user, { name: 'Mi espacio', color: 'green' });

    const res = await api(server)
      .get(`/api/v1/projects/${project.id}`)
      .set(bearer(user))
      .expect(200);
    expect(res.body).toMatchObject({
      name: 'Mi espacio',
      color: 'green',
      role: 'owner',
      member_count: 1,
      ticket_count: 0,
    });

    const list = await api(server).get('/api/v1/projects').set(bearer(user)).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].id).toBe(project.id);
  });

  it('rejects invalid project payloads', async () => {
    const user = await registerUser(server, 'proj-invalid');
    await api(server).post('/api/v1/projects').set(bearer(user)).send({ name: 'X' }).expect(400);
    await api(server)
      .post('/api/v1/projects')
      .set(bearer(user))
      .send({ name: 'Válido', color: 'red;drop' })
      .expect(400);
  });

  it('lets the owner invite existing users and manage their roles', async () => {
    const owner = await registerUser(server, 'owner-invite');
    const editor = await registerUser(server, 'editor-invite');
    const viewer = await registerUser(server, 'viewer-invite');
    const project = await createProject(server, owner);

    await addMember(server, owner, project.id, editor.email, 'editor');
    await addMember(server, owner, project.id, viewer.email, 'viewer');

    const members = await api(server)
      .get(`/api/v1/projects/${project.id}/members`)
      .set(bearer(owner))
      .expect(200);
    expect(members.body.map((m: { role: string }) => m.role).sort()).toEqual([
      'editor',
      'owner',
      'viewer',
    ]);
    expect(members.body.find((m: { user_id: string }) => m.user_id === viewer.id).email).toBe(
      viewer.email,
    );

    const promoted = await api(server)
      .patch(`/api/v1/projects/${project.id}/members/${viewer.id}`)
      .set(bearer(owner))
      .send({ role: 'editor' })
      .expect(200);
    expect(promoted.body.role).toBe('editor');

    await api(server)
      .delete(`/api/v1/projects/${project.id}/members/${viewer.id}`)
      .set(bearer(owner))
      .expect(204);
    const after = await api(server)
      .get(`/api/v1/projects/${project.id}/members`)
      .set(bearer(owner))
      .expect(200);
    expect(after.body).toHaveLength(2);
  });

  it('returns 404 when inviting an unregistered email and refuses to remove the owner', async () => {
    const owner = await registerUser(server, 'owner-edge');
    const project = await createProject(server, owner);
    await api(server)
      .post(`/api/v1/projects/${project.id}/members`)
      .set(bearer(owner))
      .send({ email: 'nadie@example.com', role: 'viewer' })
      .expect(404);
    await api(server)
      .delete(`/api/v1/projects/${project.id}/members/${owner.id}`)
      .set(bearer(owner))
      .expect(400);
  });

  it('restricts member management to the owner (and global admins)', async () => {
    const owner = await registerUser(server, 'owner-restrict');
    const editor = await registerUser(server, 'editor-restrict');
    const candidate = await registerUser(server, 'candidate-restrict');
    const admin = await createStaff(app, server, UserRole.ADMIN, 'admin-restrict');
    const project = await createProject(server, owner);
    await addMember(server, owner, project.id, editor.email, 'editor');

    // An editor cannot manage members.
    await api(server)
      .post(`/api/v1/projects/${project.id}/members`)
      .set(bearer(editor))
      .send({ email: candidate.email, role: 'viewer' })
      .expect(403);
    // A global admin can (operational override).
    await api(server)
      .post(`/api/v1/projects/${project.id}/members`)
      .set(bearer(admin))
      .send({ email: candidate.email, role: 'viewer' })
      .expect(201);
  });

  it('lets a global admin see and operate every project without being a member', async () => {
    const owner = await registerUser(server, 'owner-admin');
    const admin = await createStaff(app, server, UserRole.ADMIN, 'admin-sees');
    const project = await createProject(server, owner);
    const ticketId = await createTicketInProject(server, owner, project.id);

    const list = await api(server).get('/api/v1/projects').set(bearer(admin)).expect(200);
    expect(list.body.some((p: { id: string }) => p.id === project.id)).toBe(true);
    await api(server).get(`/api/v1/tickets/${ticketId}`).set(bearer(admin)).expect(200);
    await api(server)
      .patch(`/api/v1/tickets/${ticketId}`)
      .set(bearer(admin))
      .send({ status: 'closed' })
      .expect(200);
  });

  it('returns the board with the four columns, counts and the latest cards', async () => {
    const owner = await registerUser(server, 'board-owner');
    const project = await createProject(server, owner);
    await createTicketInProject(server, owner, project.id, { title: 'Abierta 1', status: 'open' });
    await createTicketInProject(server, owner, project.id, { title: 'Abierta 2', status: 'open' });
    await createTicketInProject(server, owner, project.id, {
      title: 'En curso',
      status: 'in_progress',
    });
    await createTicketInProject(server, owner, project.id, { title: 'Cerrada', status: 'closed' });

    const res = await api(server)
      .get(`/api/v1/projects/${project.id}/board`)
      .set(bearer(owner))
      .expect(200);
    expect(res.body.project).toMatchObject({ id: project.id, role: 'owner', ticket_count: 4 });
    expect(res.body.columns.map((c: { status: string }) => c.status)).toEqual([
      'open',
      'in_progress',
      'resolved',
      'closed',
    ]);
    const byStatus = Object.fromEntries(
      res.body.columns.map((c: { status: string; count: number }) => [c.status, c.count]),
    );
    expect(byStatus).toEqual({ open: 2, in_progress: 1, resolved: 0, closed: 1 });
    expect(res.body.members).toHaveLength(1);
  });

  it('removes the assignment when a member is removed', async () => {
    const owner = await registerUser(server, 'owner-unassign');
    const editor = await registerUser(server, 'editor-unassign');
    const project = await createProject(server, owner);
    await addMember(server, owner, project.id, editor.email, 'editor');
    const ticketId = await createTicketInProject(server, owner, project.id);
    await api(server)
      .patch(`/api/v1/tickets/${ticketId}`)
      .set(bearer(owner))
      .send({ assigned_to: editor.id })
      .expect(200);

    await api(server)
      .delete(`/api/v1/projects/${project.id}/members/${editor.id}`)
      .set(bearer(owner))
      .expect(204);
    const ticket = await api(server)
      .get(`/api/v1/tickets/${ticketId}`)
      .set(bearer(owner))
      .expect(200);
    expect(ticket.body.assigned_to).toBeNull();
  });

  it('only lets the owner edit or archive the project', async () => {
    const owner = await registerUser(server, 'owner-edit');
    const editor = await registerUser(server, 'editor-edit');
    const project = await createProject(server, owner);
    await addMember(server, owner, project.id, editor.email, 'editor');

    await api(server)
      .patch(`/api/v1/projects/${project.id}`)
      .set(bearer(editor))
      .send({ name: 'Robado' })
      .expect(403);
    const updated = await api(server)
      .patch(`/api/v1/projects/${project.id}`)
      .set(bearer(owner))
      .send({
        name: 'Renombrado',
        archived: true,
      })
      .expect(200);
    expect(updated.body).toMatchObject({ name: 'Renombrado', archived: true });
  });
});
