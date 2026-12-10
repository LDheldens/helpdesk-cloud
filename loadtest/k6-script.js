// Load test: ramp up, plateau, ramp down. Each virtual user lists tickets, reads the dashboard (when a staff
// account is configured) and creates a ticket. Login happens once in setup().
//
// Run through the Makefile:  make load
// Environment (all optional):
//   BASE_URL              default http://web:8080 (inside the frontend network)
//   LOAD_ADMIN_EMAIL      staff account for the dashboard check (default admin@helpdesk.local)
//   LOAD_ADMIN_PASSWORD   its password; without it the dashboard check is skipped
import http from 'k6/http';
import { check, group, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://web:8080';
const API = `${BASE_URL}/api/v1`;
const ADMIN_EMAIL = __ENV.LOAD_ADMIN_EMAIL || 'admin@helpdesk.local';
const ADMIN_PASSWORD = __ENV.LOAD_ADMIN_PASSWORD || '';
const USER_PASSWORD = 'LoadTest-2026!';

export const options = {
  stages: [
    { duration: '30s', target: 20 },
    { duration: '1m', target: 50 },
    { duration: '2m', target: 50 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<800'],
    http_req_failed: ['rate<0.02'],
  },
};

function login(email, password) {
  const res = http.post(`${API}/auth/login`, JSON.stringify({ email, password }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'login' },
  });
  check(res, { 'login 200': (r) => r.status === 200 });
  return res.status === 200 ? res.json('access_token') : null;
}

export function setup() {
  const email = `load.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`;
  const register = http.post(
    `${API}/auth/register`,
    JSON.stringify({ email, full_name: 'Carga de prueba', password: USER_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' }, tags: { name: 'register' } },
  );
  check(register, { 'register 201': (r) => r.status === 201 });
  const userToken = login(email, USER_PASSWORD);

  // Every run works on its own project (the load user becomes its owner).
  const project = http.post(
    `${API}/projects`,
    JSON.stringify({ name: `Carga ${Date.now()}`, description: 'Proyecto de la prueba de carga', color: 'orange' }),
    { headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' }, tags: { name: 'project_create' } },
  );
  check(project, { 'project 201': (r) => r.status === 201 });
  const projectId = project.status === 201 ? project.json('id') : null;

  const staffToken = ADMIN_PASSWORD ? login(ADMIN_EMAIL, ADMIN_PASSWORD) : null;
  return { userToken, staffToken, projectId };
}

export default function (data) {
  const auth = { Authorization: `Bearer ${data.userToken}`, 'Content-Type': 'application/json' };

  group('list tickets', () => {
    const res = http.get(`${API}/projects/${data.projectId}/tickets?page=1&limit=10`, { headers: auth, tags: { name: 'tickets_list' } });
    check(res, { 'list 200': (r) => r.status === 200 });
  });

  if (data.staffToken) {
    group('dashboard', () => {
      const res = http.get(`${API}/projects/${data.projectId}/dashboard/stats`, {
        headers: { Authorization: `Bearer ${data.staffToken}` },
        tags: { name: 'dashboard' },
      });
      check(res, { 'dashboard 200': (r) => r.status === 200 });
    });
  }

  group('create ticket', () => {
    const res = http.post(
      `${API}/projects/${data.projectId}/tickets`,
      JSON.stringify({
        title: `Carga ${__VU}-${__ITER}`,
        description: 'Ticket creado por la prueba de carga de k6.',
        category: 'software',
        priority: 'medium',
      }),
      { headers: auth, tags: { name: 'tickets_create' } },
    );
    check(res, { 'create 201': (r) => r.status === 201 });
  });

  sleep(1);
}
