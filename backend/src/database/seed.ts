import { randomBytes } from 'crypto';
import { DataSource } from 'typeorm';
import { Env } from '../config/env.schema';
import { hashPassword } from '../common/security/password';
import { computeSlaDueAt, isSlaBreached } from '../modules/tickets/sla';
import { ProjectMember } from './entities/project-member.entity';
import { Project } from './entities/project.entity';
import { Ticket } from './entities/ticket.entity';
import { User } from './entities/user.entity';
import {
  ProjectRole,
  TicketCategory,
  TicketPriority,
  TicketStatus,
  UserRole,
} from './entities/enums';

const HOUR_MS = 60 * 60 * 1000;

interface DemoUser {
  email: string;
  full_name: string;
  role: UserRole;
  password?: string;
}

interface DemoTicket {
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  /** Hours ago the ticket was "created", so SLA states vary in the demo. */
  age_hours: number;
  assign: boolean;
}

interface DemoProject {
  name: string;
  description: string;
  color: string;
  /** Email of the owner. */
  owner: string;
  members: { email: string; role: ProjectRole }[];
  tickets: DemoTicket[];
}

export interface SeedSummary {
  usersCreated: string[];
  usersSkipped: string[];
  projectsCreated: string[];
  projectsSkipped: string[];
  ticketsCreated: number;
  ticketsSkipped: number;
}

/** Demo accounts. Passwords come from SEED_*_PASSWORD or are generated and printed once. */
function demoUsers(env: Env): Array<DemoUser & { key: 'admin' | 'agent' | 'user' }> {
  return [
    {
      key: 'admin',
      email: 'admin@helpdesk.local',
      full_name: 'Administrador Demo',
      role: UserRole.ADMIN,
      password: env.SEED_ADMIN_PASSWORD,
    },
    {
      key: 'agent',
      email: 'agente@helpdesk.local',
      full_name: 'Agente Demo',
      role: UserRole.AGENT,
      password: env.SEED_AGENT_PASSWORD,
    },
    {
      key: 'user',
      email: 'usuario@helpdesk.local',
      full_name: 'Usuario Demo',
      role: UserRole.USER,
      password: env.SEED_USER_PASSWORD,
    },
  ];
}

const SUPPORT_TICKETS: DemoTicket[] = [
  {
    title: '[Demo] Portátil no enciende',
    description: 'El equipo no muestra señal al presionar el botón de encendido.',
    category: TicketCategory.HARDWARE,
    priority: TicketPriority.HIGH,
    status: TicketStatus.OPEN,
    age_hours: 6,
    assign: false,
  },
  {
    title: '[Demo] Impresora sin conexión en red',
    description: 'La impresora del piso 2 aparece offline desde esta mañana.',
    category: TicketCategory.RED,
    priority: TicketPriority.MEDIUM,
    status: TicketStatus.IN_PROGRESS,
    age_hours: 30,
    assign: true,
  },
  {
    title: '[Demo] Solicitud de acceso a carpeta compartida',
    description: 'Necesito acceso de lectura a la carpeta de finanzas.',
    category: TicketCategory.ACCESOS,
    priority: TicketPriority.LOW,
    status: TicketStatus.OPEN,
    age_hours: 2,
    assign: false,
  },
  {
    title: '[Demo] Office no activa la licencia',
    description: 'Aparece el mensaje de licencia no válida al abrir Word.',
    category: TicketCategory.SOFTWARE,
    priority: TicketPriority.MEDIUM,
    status: TicketStatus.RESOLVED,
    age_hours: 50,
    assign: true,
  },
  {
    title: '[Demo] VPN se desconecta cada 10 minutos',
    description: 'La conexión VPN al campus se corta de forma recurrente.',
    category: TicketCategory.RED,
    priority: TicketPriority.HIGH,
    status: TicketStatus.IN_PROGRESS,
    age_hours: 9,
    assign: true,
  },
  {
    title: '[Demo] Cambio de contraseña de correo',
    description: 'Olvidé mi contraseña y no puedo restablecerla.',
    category: TicketCategory.ACCESOS,
    priority: TicketPriority.HIGH,
    status: TicketStatus.RESOLVED,
    age_hours: 3,
    assign: true,
  },
  {
    title: '[Demo] Monitor con parpadeo',
    description: 'La pantalla parpadea intermitentemente con cualquier aplicación.',
    category: TicketCategory.HARDWARE,
    priority: TicketPriority.LOW,
    status: TicketStatus.OPEN,
    age_hours: 80,
    assign: false,
  },
  {
    title: '[Demo] Instalar visual studio code',
    description: 'Solicito instalación de VS Code en mi equipo de trabajo.',
    category: TicketCategory.SOFTWARE,
    priority: TicketPriority.LOW,
    status: TicketStatus.CLOSED,
    age_hours: 120,
    assign: true,
  },
  {
    title: '[Demo] Lentitud general del sistema',
    description: 'El equipo tarda varios minutos en abrir cualquier programa.',
    category: TicketCategory.HARDWARE,
    priority: TicketPriority.MEDIUM,
    status: TicketStatus.OPEN,
    age_hours: 26,
    assign: false,
  },
  {
    title: '[Demo] Wi-Fi no reconoce la red corporativa',
    description: 'Solo aparece la red de invitados en mi laptop.',
    category: TicketCategory.RED,
    priority: TicketPriority.MEDIUM,
    status: TicketStatus.OPEN,
    age_hours: 1,
    assign: false,
  },
  {
    title: '[Demo] Alta de usuario nuevo',
    description: 'Se incorpora una persona de contabilidad el lunes.',
    category: TicketCategory.ACCESOS,
    priority: TicketPriority.MEDIUM,
    status: TicketStatus.IN_PROGRESS,
    age_hours: 14,
    assign: true,
  },
  {
    title: '[Demo] Error al exportar reporte en Excel',
    description: 'Excel se cierra al exportar el reporte mensual.',
    category: TicketCategory.SOFTWARE,
    priority: TicketPriority.HIGH,
    status: TicketStatus.OPEN,
    age_hours: 5,
    assign: false,
  },
  {
    title: '[Demo] Teclado con teclas que no responden',
    description: 'Las teclas E y R no responden de forma consistente.',
    category: TicketCategory.HARDWARE,
    priority: TicketPriority.LOW,
    status: TicketStatus.RESOLVED,
    age_hours: 60,
    assign: true,
  },
  {
    title: '[Demo] Certificado de la intranet vencido',
    description: 'El navegador muestra advertencia de certificado no válido.',
    category: TicketCategory.RED,
    priority: TicketPriority.HIGH,
    status: TicketStatus.OPEN,
    age_hours: 12,
    assign: false,
  },
  {
    title: '[Demo] Restablecer MFA en la cuenta',
    description: 'Cambié de teléfono y perdí el segundo factor de autenticación.',
    category: TicketCategory.ACCESOS,
    priority: TicketPriority.HIGH,
    status: TicketStatus.IN_PROGRESS,
    age_hours: 2,
    assign: true,
  },
  {
    title: '[Demo] Solicitud de licencia de Adobe Acrobat',
    description: 'Necesito licencia para firmar contratos en PDF.',
    category: TicketCategory.SOFTWARE,
    priority: TicketPriority.LOW,
    status: TicketStatus.OPEN,
    age_hours: 40,
    assign: false,
  },
  {
    title: '[Demo] Pantalla de laptop rota',
    description: 'La pantalla tiene una línea vertical que impide leer.',
    category: TicketCategory.HARDWARE,
    priority: TicketPriority.HIGH,
    status: TicketStatus.CLOSED,
    age_hours: 200,
    assign: true,
  },
  {
    title: '[Demo] Correo no sincroniza en el móvil',
    description: 'La cuenta corporativa en el teléfono no recibe correos nuevos.',
    category: TicketCategory.SOFTWARE,
    priority: TicketPriority.MEDIUM,
    status: TicketStatus.OPEN,
    age_hours: 33,
    assign: false,
  },
  {
    title: '[Demo] Acceso al sistema de nómina',
    description: 'Solicito permisos de consulta en el módulo de nómina.',
    category: TicketCategory.ACCESOS,
    priority: TicketPriority.MEDIUM,
    status: TicketStatus.RESOLVED,
    age_hours: 70,
    assign: true,
  },
  {
    title: '[Demo] Cable de red dañado en oficina 4',
    description: 'El cable del puesto 4 está pelado y el equipo pierde conexión.',
    category: TicketCategory.RED,
    priority: TicketPriority.LOW,
    status: TicketStatus.OPEN,
    age_hours: 8,
    assign: false,
  },
];

const ONBOARDING_TICKETS: DemoTicket[] = [
  {
    title: '[Onboarding] Preparar equipo del nuevo ingreso',
    description: 'Configurar el portátil, cuentas y accesos del nuevo compañero.',
    category: TicketCategory.HARDWARE,
    priority: TicketPriority.HIGH,
    status: TicketStatus.OPEN,
    age_hours: 5,
    assign: false,
  },
  {
    title: '[Onboarding] Alta en el directorio corporativo',
    description: 'Crear la cuenta y añadirla a los grupos iniciales.',
    category: TicketCategory.ACCESOS,
    priority: TicketPriority.MEDIUM,
    status: TicketStatus.IN_PROGRESS,
    age_hours: 20,
    assign: true,
  },
  {
    title: '[Onboarding] Sesión de bienvenida',
    description: 'Agendar la sesión de bienvenida con el equipo.',
    category: TicketCategory.OTROS,
    priority: TicketPriority.LOW,
    status: TicketStatus.RESOLVED,
    age_hours: 48,
    assign: true,
  },
  {
    title: '[Onboarding] Revisar checklist de la primera semana',
    description: 'Confirmar que se completaron las tareas de la primera semana.',
    category: TicketCategory.OTROS,
    priority: TicketPriority.LOW,
    status: TicketStatus.OPEN,
    age_hours: 1,
    assign: false,
  },
];

const INFRA_TICKETS: DemoTicket[] = [
  {
    title: '[Infra] Renovar certificado del balanceador',
    description: 'El certificado TLS del balanceador caduca el próximo mes.',
    category: TicketCategory.RED,
    priority: TicketPriority.HIGH,
    status: TicketStatus.OPEN,
    age_hours: 4,
    assign: false,
  },
  {
    title: '[Infra] Ampliar disco del servidor de backups',
    description: 'El volumen de backups se acerca al 90 % de uso.',
    category: TicketCategory.HARDWARE,
    priority: TicketPriority.HIGH,
    status: TicketStatus.IN_PROGRESS,
    age_hours: 18,
    assign: true,
  },
  {
    title: '[Infra] Actualizar imagen base de contenedores',
    description: 'Programar la actualización de la imagen base Node y Nginx.',
    category: TicketCategory.SOFTWARE,
    priority: TicketPriority.MEDIUM,
    status: TicketStatus.OPEN,
    age_hours: 30,
    assign: false,
  },
  {
    title: '[Infra] Revisar alertas de Prometheus',
    description: 'Ajustar umbrales de las alertas de CPU y latencia.',
    category: TicketCategory.OTROS,
    priority: TicketPriority.LOW,
    status: TicketStatus.RESOLVED,
    age_hours: 80,
    assign: true,
  },
];

const DEMO_PROJECTS: DemoProject[] = [
  {
    name: 'Soporte TI',
    description: 'Incidencias y peticiones del equipo de soporte técnico.',
    color: 'blue',
    owner: 'admin@helpdesk.local',
    members: [
      { email: 'agente@helpdesk.local', role: ProjectRole.EDITOR },
      { email: 'usuario@helpdesk.local', role: ProjectRole.EDITOR },
    ],
    tickets: SUPPORT_TICKETS,
  },
  {
    name: 'Onboarding',
    description: 'Incorporación de nuevas personas al equipo.',
    color: 'green',
    owner: 'agente@helpdesk.local',
    members: [
      { email: 'admin@helpdesk.local', role: ProjectRole.EDITOR },
      { email: 'usuario@helpdesk.local', role: ProjectRole.VIEWER },
    ],
    tickets: ONBOARDING_TICKETS,
  },
  {
    name: 'Infraestructura',
    description: 'Servidores, red y monitorización.',
    color: 'purple',
    owner: 'admin@helpdesk.local',
    members: [{ email: 'agente@helpdesk.local', role: ProjectRole.EDITOR }],
    tickets: INFRA_TICKETS,
  },
];

/** Idempotent demo data: creates missing users, projects, memberships and tickets. */
export async function seedDemoData(
  dataSource: DataSource,
  env: Env,
): Promise<{ summary: SeedSummary; generatedPasswords: Record<string, string> }> {
  const users = dataSource.getRepository(User);
  const projects = dataSource.getRepository(Project);
  const members = dataSource.getRepository(ProjectMember);
  const tickets = dataSource.getRepository(Ticket);
  const summary: SeedSummary = {
    usersCreated: [],
    usersSkipped: [],
    projectsCreated: [],
    projectsSkipped: [],
    ticketsCreated: 0,
    ticketsSkipped: 0,
  };
  const generatedPasswords: Record<string, string> = {};
  const byEmail = new Map<string, User>();

  for (const demo of demoUsers(env)) {
    const existing = await users.findOne({ where: { email: demo.email } });
    if (existing) {
      summary.usersSkipped.push(demo.email);
      byEmail.set(demo.email, existing);
      continue;
    }
    let password = demo.password;
    if (!password) {
      password = randomBytes(12).toString('base64url');
      generatedPasswords[demo.email] = password;
    }
    const created = await users.save(
      users.create({
        email: demo.email,
        full_name: demo.full_name,
        password_hash: await hashPassword(password),
        role: demo.role,
        is_active: true,
      }),
    );
    summary.usersCreated.push(demo.email);
    byEmail.set(demo.email, created);
  }

  const userByEmail = (email: string): User => {
    const user = byEmail.get(email);
    if (!user) throw new Error(`Demo user ${email} is missing after seeding`);
    return user;
  };

  const ensureMember = async (
    projectId: string,
    userId: string,
    role: ProjectRole,
    addedBy: string | null,
  ) => {
    const existing = await members.findOne({ where: { project_id: projectId, user_id: userId } });
    if (!existing) {
      await members.save({ project_id: projectId, user_id: userId, role, added_by: addedBy });
    }
  };

  /** Reuses the pre-existing "Soporte general" project (from the migration) for the support demo board. */
  const existingSupport = await projects.findOne({ where: { name: 'Soporte TI' } });
  const legacySupport = existingSupport
    ? null
    : await projects.findOne({ where: { name: 'Soporte general' } });

  for (const definition of DEMO_PROJECTS) {
    const isSupport = definition.name === 'Soporte TI';
    let project =
      existingSupport && isSupport
        ? existingSupport
        : legacySupport && isSupport
          ? legacySupport
          : null;
    if (!project) {
      project = await projects.findOne({ where: { name: definition.name } });
    }

    const owner = userByEmail(definition.owner);
    if (!project) {
      project = await projects.save(
        projects.create({
          name: definition.name,
          description: definition.description,
          color: definition.color,
          owner_id: owner.id,
          archived: false,
        }),
      );
      summary.projectsCreated.push(definition.name);
    } else {
      summary.projectsSkipped.push(project.name);
    }

    await ensureMember(project.id, owner.id, ProjectRole.OWNER, null);
    for (const member of definition.members) {
      const target = userByEmail(member.email);
      if (target.id !== owner.id) {
        await ensureMember(project.id, target.id, member.role, owner.id);
      }
    }

    const agent = userByEmail('agente@helpdesk.local');
    for (const seed of definition.tickets) {
      if (await tickets.exists({ where: { title: seed.title } })) {
        summary.ticketsSkipped++;
        continue;
      }
      const createdAt = new Date(Date.now() - seed.age_hours * HOUR_MS);
      const dueAt = computeSlaDueAt(seed.priority, createdAt);
      await tickets.save(
        tickets.create({
          project_id: project.id,
          title: seed.title,
          description: seed.description,
          category: seed.category,
          priority: seed.priority,
          status: seed.status,
          created_by: userByEmail('usuario@helpdesk.local').id,
          assigned_to: seed.assign
            ? definition.tickets.indexOf(seed) % 2 === 0
              ? owner.id
              : agent.id
            : null,
          created_at: createdAt,
          sla_due_at: dueAt,
          sla_breached: isSlaBreached(dueAt, new Date()),
        }),
      );
      summary.ticketsCreated++;
    }
  }

  return { summary, generatedPasswords };
}
