/*
 * Turns on row-level security for every table in the "public" schema.
 *
 * Supabase publishes this schema through its own Data API, which accepts the
 * project's (public) anon key. With RLS on and no policies, that API returns
 * nothing. Payload connects as the tables' owner, which RLS does not apply
 * to, so the website and admin keep working unchanged.
 *
 * Tables added by later migrations need the same: re-run this statement, or
 * turn the Data API off in Supabase (Settings > Data API).
 */
import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$
  DECLARE t text;
  BEGIN
    FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END LOOP;
  END $$;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DO $$
  DECLARE t text;
  BEGIN
    FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
      EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY', t);
    END LOOP;
  END $$;`)
}
