import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Introduces projects (workspaces with a board) and project membership.
 *
 * Existing installations keep working: if there are tickets without a project, a "Soporte general"
 * project is created, every user becomes a member (editors) and all tickets are assigned to it.
 * On an empty database nothing is backfilled, so a fresh install starts clean and the seed creates
 * the demo projects.
 */
export class AddProjects1796170000000 implements MigrationInterface {
  name = 'AddProjects1796170000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."project_members_role_enum" AS ENUM('owner', 'editor', 'viewer')`,
    );
    await queryRunner.query(
      `CREATE TABLE "projects" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" character varying(120) NOT NULL,
        "description" text NOT NULL DEFAULT '',
        "color" character varying(24) NOT NULL DEFAULT 'blue',
        "owner_id" uuid NOT NULL,
        "archived" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_projects" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE TABLE "project_members" (
        "project_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "role" "public"."project_members_role_enum" NOT NULL DEFAULT 'viewer',
        "added_by" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_project_members" PRIMARY KEY ("project_id", "user_id")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_project_members_user" ON "project_members" ("user_id")`,
    );
    await queryRunner.query(`ALTER TABLE "tickets" ADD "project_id" uuid`);

    // Backfill: only when there is data to preserve.
    const [{ tickets }] = (await queryRunner.query(
      'SELECT COUNT(*)::int AS tickets FROM tickets WHERE project_id IS NULL',
    )) as { tickets: number }[];

    if (tickets > 0) {
      const owners = (await queryRunner.query(
        `SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC, id ASC LIMIT 1`,
      )) as { id: string }[];
      const fallback =
        owners.length > 0
          ? owners
          : ((await queryRunner.query(
              'SELECT id FROM users ORDER BY created_at ASC, id ASC LIMIT 1',
            )) as { id: string }[]);
      const ownerId = fallback[0]?.id;
      if (!ownerId) {
        throw new Error('Cannot backfill projects: there are tickets but no users');
      }

      const [project] = (await queryRunner.query(
        `INSERT INTO projects (name, description, color, owner_id)
         VALUES ('Soporte general', 'Proyecto creado al introducir espacios de trabajo por proyecto.', 'blue', $1)
         RETURNING id`,
        [ownerId],
      )) as { id: string }[];

      await queryRunner.query(
        `INSERT INTO project_members (project_id, user_id, role, added_by) VALUES ($1, $2, 'owner', NULL)`,
        [project.id, ownerId],
      );
      // Everyone else becomes an editor so current users keep creating and moving their tickets.
      await queryRunner.query(
        `INSERT INTO project_members (project_id, user_id, role, added_by)
         SELECT $1, id, 'editor', $2 FROM users WHERE id <> $3
         ON CONFLICT DO NOTHING`,
        [project.id, ownerId, ownerId],
      );
      await queryRunner.query('UPDATE tickets SET project_id = $1 WHERE project_id IS NULL', [
        project.id,
      ]);
    }

    await queryRunner.query(`ALTER TABLE "tickets" ALTER COLUMN "project_id" SET NOT NULL`);
    await queryRunner.query(
      `CREATE INDEX "idx_tickets_project_status" ON "tickets" ("project_id", "status")`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" ADD CONSTRAINT "FK_projects_owner" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_members" ADD CONSTRAINT "FK_project_members_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_members" ADD CONSTRAINT "FK_project_members_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "tickets" ADD CONSTRAINT "FK_tickets_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "tickets" DROP CONSTRAINT "FK_tickets_project"`);
    await queryRunner.query(
      `ALTER TABLE "project_members" DROP CONSTRAINT "FK_project_members_user"`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_members" DROP CONSTRAINT "FK_project_members_project"`,
    );
    await queryRunner.query(`ALTER TABLE "projects" DROP CONSTRAINT "FK_projects_owner"`);
    await queryRunner.query(`DROP INDEX "public"."idx_tickets_project_status"`);
    await queryRunner.query(`ALTER TABLE "tickets" DROP COLUMN "project_id"`);
    await queryRunner.query(`DROP INDEX "public"."idx_project_members_user"`);
    await queryRunner.query(`DROP TABLE "project_members"`);
    await queryRunner.query(`DROP TABLE "projects"`);
    await queryRunner.query(`DROP TYPE "public"."project_members_role_enum"`);
  }
}
