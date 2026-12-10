import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { validateEnv } from '../../src/config/env.schema';
import { createDataSource } from '../../src/database/data-source';
import { UserRole } from '../../src/database/entities/enums';
import { runMigrationsWithLock } from '../../src/database/migrate';
import { UsersService } from '../../src/modules/users/users.service';

export const PASSWORD = 'Password123!';

export interface Session {
  token: string;
  id: string;
  email: string;
}

/** Drops the public schema and applies every migration from scratch (also proves they run on an empty DB). */
export async function resetDatabase(): Promise<void> {
  const ds = createDataSource(validateEnv(process.env));
  await ds.initialize();
  try {
    await ds.query('DROP SCHEMA public CASCADE');
    await ds.query('CREATE SCHEMA public');
    await runMigrationsWithLock(ds);
  } finally {
    await ds.destroy();
  }
}

export async function createTestApp(): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app, validateEnv(process.env));
  await app.init();
  return app;
}

/** Logger stub that keeps test output readable. */
export const silentLogger = {
  log: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  debug: () => undefined,
} as unknown as Logger;

let counter = 0;
export function uniqueEmail(prefix: string): string {
  counter++;
  return `${prefix}.${Date.now()}.${counter}@example.com`;
}

export const api = (server: unknown) => request(server as Parameters<typeof request>[0]);

/** Registers a normal user through the public endpoint and returns a logged-in session. */
export async function registerUser(server: unknown, prefix = 'user'): Promise<Session> {
  const email = uniqueEmail(prefix);
  await api(server)
    .post('/api/v1/auth/register')
    .send({ email, full_name: `Persona ${prefix}`, password: PASSWORD })
    .expect(201);
  return login(server, email);
}

export async function login(server: unknown, email: string): Promise<Session> {
  const res = await api(server)
    .post('/api/v1/auth/login')
    .send({ email, password: PASSWORD })
    .expect(200);
  const me = await api(server)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${res.body.access_token as string}`)
    .expect(200);
  return { token: res.body.access_token as string, id: me.body.id as string, email };
}

/** Staff cannot self-register, so tests create them through the service layer. */
export async function createStaff(
  app: NestExpressApplication,
  server: unknown,
  role: UserRole,
  prefix: string,
): Promise<Session> {
  const email = uniqueEmail(prefix);
  await app
    .get(UsersService)
    .create({ email, full_name: `Staff ${prefix}`, password: PASSWORD, role });
  return login(server, email);
}

export const bearer = (session: Session) => ({ Authorization: `Bearer ${session.token}` });

export const ticketPayload = (overrides: Record<string, unknown> = {}) => ({
  title: 'Equipo sin conexión',
  description: 'Mi equipo no conecta con la red desde esta mañana.',
  category: 'red',
  priority: 'high',
  ...overrides,
});

export interface ProjectRef {
  id: string;
  name: string;
}

/** Creates a project; the caller becomes its owner. */
export async function createProject(
  server: unknown,
  owner: Session,
  overrides: Record<string, unknown> = {},
): Promise<ProjectRef> {
  const res = await api(server)
    .post('/api/v1/projects')
    .set(bearer(owner))
    .send({ name: `Proyecto ${uniqueEmail('p')}`, ...overrides })
    .expect(201);
  return { id: res.body.id as string, name: res.body.name as string };
}

/** Creates a card in a project; returns its id. */
export async function createTicketInProject(
  server: unknown,
  session: Session,
  projectId: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const res = await api(server)
    .post(`/api/v1/projects/${projectId}/tickets`)
    .set(bearer(session))
    .send(ticketPayload(overrides))
    .expect(201);
  return res.body.id as string;
}

/** Owner adds an existing user by email. */
export async function addMember(
  server: unknown,
  owner: Session,
  projectId: string,
  email: string,
  role: 'editor' | 'viewer' = 'editor',
): Promise<void> {
  await api(server)
    .post(`/api/v1/projects/${projectId}/members`)
    .set(bearer(owner))
    .send({ email, role })
    .expect(201);
}
