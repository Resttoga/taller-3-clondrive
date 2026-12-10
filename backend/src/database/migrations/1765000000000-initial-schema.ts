import type { MigrationInterface, QueryRunner } from 'typeorm';

// Equivale a la antigua migración 0000_init.sql de Drizzle.
// Si la base ya fue creada por Drizzle (tabla "users" existente) no hace nada,
// así las bases locales previas siguen funcionando sin recrear el volumen.
export class InitialSchema1765000000000 implements MigrationInterface {
  name = 'InitialSchema1765000000000';

  async up(q: QueryRunner): Promise<void> {
    const [{ exists }] = await q.query(
      `SELECT to_regclass('public.users') IS NOT NULL AS exists`,
    );
    if (exists) return;

    await q.query(
      `CREATE TYPE "public"."file_status" AS ENUM('PENDING', 'PROCESSING', 'READY', 'FAILED', 'CANCELLED')`,
    );
    await q.query(
      `CREATE TYPE "public"."permission" AS ENUM('READ', 'EDIT')`,
    );
    await q.query(`CREATE TABLE "users" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "username" text NOT NULL,
      "password_hash" text NOT NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT "users_username_unique" UNIQUE("username")
    )`);
    await q.query(`CREATE TABLE "folders" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "name" text NOT NULL,
      "owner_id" uuid NOT NULL,
      "parent_id" uuid,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT "folders_owner_parent_name_uq" UNIQUE NULLS NOT DISTINCT("owner_id","parent_id","name")
    )`);
    await q.query(`CREATE TABLE "files" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "name" text NOT NULL,
      "mime_type" text NOT NULL,
      "size" bigint NOT NULL,
      "s3_key" text NOT NULL,
      "status" "file_status" DEFAULT 'PENDING' NOT NULL,
      "owner_id" uuid NOT NULL,
      "folder_id" uuid,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT "files_s3_key_unique" UNIQUE("s3_key")
    )`);
    await q.query(`CREATE TABLE "shares" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "permission" "permission" DEFAULT 'READ' NOT NULL,
      "file_id" uuid,
      "folder_id" uuid,
      "shared_with_id" uuid NOT NULL,
      "shared_by_id" uuid NOT NULL,
      "created_at" timestamp with time zone DEFAULT now() NOT NULL,
      CONSTRAINT "shares_exactly_one_target" CHECK (("file_id" IS NULL) <> ("folder_id" IS NULL))
    )`);

    await q.query(`ALTER TABLE "files" ADD CONSTRAINT "files_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action`);
    await q.query(`ALTER TABLE "files" ADD CONSTRAINT "files_folder_id_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."folders"("id") ON DELETE cascade ON UPDATE no action`);
    await q.query(`ALTER TABLE "folders" ADD CONSTRAINT "folders_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action`);
    await q.query(`ALTER TABLE "folders" ADD CONSTRAINT "folders_parent_id_folders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."folders"("id") ON DELETE cascade ON UPDATE no action`);
    await q.query(`ALTER TABLE "shares" ADD CONSTRAINT "shares_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE cascade ON UPDATE no action`);
    await q.query(`ALTER TABLE "shares" ADD CONSTRAINT "shares_folder_id_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."folders"("id") ON DELETE cascade ON UPDATE no action`);
    await q.query(`ALTER TABLE "shares" ADD CONSTRAINT "shares_shared_with_id_users_id_fk" FOREIGN KEY ("shared_with_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action`);
    await q.query(`ALTER TABLE "shares" ADD CONSTRAINT "shares_shared_by_id_users_id_fk" FOREIGN KEY ("shared_by_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action`);

    await q.query(`CREATE INDEX "files_owner_folder_idx" ON "files" USING btree ("owner_id","folder_id")`);
    await q.query(`CREATE INDEX "folders_parent_idx" ON "folders" USING btree ("parent_id")`);
    await q.query(`CREATE UNIQUE INDEX "shares_file_user_uq" ON "shares" USING btree ("file_id","shared_with_id")`);
    await q.query(`CREATE UNIQUE INDEX "shares_folder_user_uq" ON "shares" USING btree ("folder_id","shared_with_id")`);
    await q.query(`CREATE INDEX "shares_shared_with_idx" ON "shares" USING btree ("shared_with_id")`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "shares"`);
    await q.query(`DROP TABLE "files"`);
    await q.query(`DROP TABLE "folders"`);
    await q.query(`DROP TABLE "users"`);
    await q.query(`DROP TYPE "public"."permission"`);
    await q.query(`DROP TYPE "public"."file_status"`);
  }
}
