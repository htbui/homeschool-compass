/// <reference types="node" />
// Explicit grants: the production project turns off Supabase's "Automatically
// expose new tables and functions", so anon / authenticated / service_role get
// only what the migrations grant. This builds a scratch database in the local
// stack from Supabase's own schemas (auth, storage, extensions) plus every
// migration in this repo, with no default privileges for new objects (and no
// EXECUTE for PUBLIC), then checks:
//   * every public table has row-level security on;
//   * every privilege a role has is backed by a policy for that command
//     (least privilege), and every policy has the privilege it needs (no dead
//     policies, so the app's direct table access works);
//   * the tables and RPCs the app and edge functions call are reachable by the
//     right roles, and service-role-only functions are not;
//   * real requests as anon and as a signed-in parent work end to end.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = new URL('../..', import.meta.url).pathname;
const DB = `grants_check_${Date.now().toString(36)}`;
const CONTAINER = 'supabase_db_freerange';

/** psql in the local stack's database container. Superuser (supabase_admin) for setup, postgres for migrations. */
function psql(db: string, sql: string, user: 'supabase_admin' | 'postgres' = 'supabase_admin'): string {
  return execFileSync('docker', ['exec', '-i', '-e', 'PGPASSWORD=postgres', CONTAINER, 'psql', '-h', '127.0.0.1', '-U', user, '-d', db, '-v', 'ON_ERROR_STOP=1', '-tAq'], { input: sql, maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
}
const q = (sql: string) => psql(DB, sql);
const rows = (sql: string) => q(sql).split('\n').filter(Boolean).map((l) => l.split('|'));

/** Names the app and edge functions use: `.from('x')` tables and `.rpc('x')` functions. */
function usedNames(dir: string, re: RegExp, out = new Set<string>()): Set<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== '__tests__' && e.name !== 'node_modules') usedNames(p, re, out);
    } else if (/\.(ts|tsx)$/.test(e.name)) {
      for (const m of readFileSync(p, 'utf8').matchAll(re)) out.add(m[1]);
    }
  }
  return out;
}
const FROM = /\.from\('([a-z_]+)'\)/g;
const RPC = /\.rpc\(\s*'([a-z_]+)'/g;
const appTables = usedNames(join(ROOT, 'src'), FROM);
const appRpcs = usedNames(join(ROOT, 'src'), RPC);
const edgeTables = usedNames(join(ROOT, 'supabase/functions'), FROM);
const edgeRpcs = new Set([...usedNames(join(ROOT, 'supabase/functions'), RPC), 'settle_order', 'settle_delayed_payment']);

const PRIV: Record<string, string[]> = { SELECT: ['SELECT'], INSERT: ['INSERT'], UPDATE: ['UPDATE'], DELETE: ['DELETE'], ALL: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'] };

beforeAll(() => {
  psql('postgres', `create database ${DB} owner postgres`);
  // Supabase's own schemas, as the stack set them up (with their grants), but nothing of ours.
  const base = execFileSync('docker', ['exec', '-e', 'PGPASSWORD=postgres', CONTAINER, 'pg_dump', '-h', '127.0.0.1', '-U', 'supabase_admin', '-d', 'postgres', '--schema-only', '-n', 'auth', '-n', 'storage', '-n', 'extensions'], { maxBuffer: 64 * 1024 * 1024 }).toString();
  // Leave out anything in those schemas that points at public objects (e.g. triggers another branch put on auth.users).
  const ours = base.split(/;\n\n/).filter((stmt) => !/\bpublic\./.test(stmt)).join(';\n\n');
  q(`${ours};
     create publication supabase_realtime;
     grant usage on schema public to anon, authenticated, service_role;
     -- "Automatically expose new tables and functions" off, and stricter still: no EXECUTE for PUBLIC either.
     alter default privileges for role postgres revoke execute on functions from public;
     alter default privileges for role supabase_admin revoke execute on functions from public;`);
  for (const f of readdirSync(join(ROOT, 'supabase/migrations')).filter((x) => x.endsWith('.sql')).sort()) {
    psql(DB, readFileSync(join(ROOT, 'supabase/migrations', f), 'utf8'), 'postgres');
  }
}, 240_000);

afterAll(() => {
  try {
    psql('postgres', `drop database if exists ${DB} with (force)`);
  } catch {
    // Leave it for the next run's cleanup rather than fail the suite.
  }
});

describe('explicit grants (auto-expose off)', () => {
  it('found the app’s tables and RPCs to check', () => {
    expect(appTables.size).toBeGreaterThan(15);
    expect(appRpcs.size).toBeGreaterThan(30);
  });

  it('every public table has row-level security on', () => {
    const off = rows(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`);
    expect(off).toEqual([]);
  });

  it('every table privilege anon or authenticated has is backed by a policy (least privilege)', () => {
    // Table-level and column-level privileges, per role.
    const granted = rows(`
      select table_name, grantee, privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and grantee in ('anon', 'authenticated')
      union
      select table_name, grantee, privilege_type from information_schema.column_privileges
       where table_schema = 'public' and grantee in ('anon', 'authenticated')`);
    const allowed = new Set(
      rows(`select tablename, unnest(roles)::text, cmd from pg_policies where schemaname = 'public'`).flatMap(([t, role, cmd]) => PRIV[cmd].map((p) => `${t}|${role}|${p}`)),
    );
    const extra = granted.map((r) => r.join('|')).filter((g) => !allowed.has(g));
    expect(extra).toEqual([]);
  });

  it('every policy has the privilege it needs, so the app’s direct access works', () => {
    const missing = rows(`select tablename, unnest(roles)::text, cmd from pg_policies where schemaname = 'public'`).flatMap(([t, role, cmd]) =>
      PRIV[cmd].filter((p) => {
        // UPDATE may be limited to some columns (families: only the name), and so may SELECT
        // (organizer_profiles: the public page's columns, never the phone or agreements).
        const sql = p === 'UPDATE' || p === 'SELECT'
          ? `select has_table_privilege('${role}', 'public.${t}', '${p}') or has_any_column_privilege('${role}', 'public.${t}', '${p}')`
          : `select has_table_privilege('${role}', 'public.${t}', '${p}')`;
        return q(sql) !== 't';
      }).map((p) => `${t} ${role} ${p}`),
    );
    expect(missing).toEqual([]);
  });

  it('every table the app or edge functions read is reachable by the role that reads it', () => {
    const unreachable = [...appTables].filter((t) => q(`select has_table_privilege('authenticated', 'public.${t}', 'SELECT') or has_any_column_privilege('authenticated', 'public.${t}', 'SELECT')`) !== 't');
    expect(unreachable).toEqual([]);
    const edge = [...edgeTables].filter((t) => q(`select has_table_privilege('service_role', 'public.${t}', 'SELECT')`) !== 't');
    expect(edge).toEqual([]);
    // Nobody but the functions touches these.
    for (const t of ['coop_class_members', 'coop_class_releases', 'coop_class_removals', 'family_verifications', 'lesson_reports', 'package_releases', 'page_fetches', 'zcta', 'app_admins']) {
      expect(q(`select has_table_privilege('anon', 'public.${t}', 'SELECT') or has_table_privilege('authenticated', 'public.${t}', 'SELECT')`), t).toBe('f');
    }
  });

  it('every RPC the app calls is executable when signed in, and the payment ones only by the service role', () => {
    const fn = (name: string) => `(select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = '${name}' limit 1)`;
    const notCallable = [...appRpcs].filter((r) => q(`select coalesce(has_function_privilege('authenticated', ${fn(r)}, 'EXECUTE'), false)`) !== 't');
    expect(notCallable).toEqual([]);
    const edgeMissing = [...edgeRpcs].filter((r) => q(`select coalesce(has_function_privilege('service_role', ${fn(r)}, 'EXECUTE'), false)`) !== 't');
    expect(edgeMissing).toEqual([]);
    for (const r of ['checkout_record', 'settle_order', 'settle_delayed_payment', 'claim_page_fetch', 'quote_order', 'record_vendor_verification', 'program_signup_record']) {
      expect(q(`select has_function_privilege('authenticated', ${fn(r)}, 'EXECUTE') or has_function_privilege('anon', ${fn(r)}, 'EXECUTE')`), r).toBe('f');
    }
  });

  it('real requests work: browsing signed out, and a parent using their family', () => {
    // Signed out: the catalog.
    expect(q(`set role anon; select count(*) >= 0 from public.listings; select count(*) >= 0 from public.reviews; select count(*) >= 0 from public.bundles; select count(*) >= 0 from public.creator_profiles;`)).toBe('t\nt\nt\nt');
    expect(() => q(`set role anon; select * from public.purchases`)).toThrow(/permission denied/);
    expect(() => q(`set role anon; select * from public.packages`)).toThrow(/permission denied/);
    // A signed-in parent (a user row, then requests carrying their JWT claims).
    const uid = q(`insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, created_at, updated_at)
                   values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'grants-${DB}@example.test', now(), now(), now()) returning id`);
    const as = (sql: string) => q(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', true); ${sql}; commit;`);
    const fid = as(`select family_id from public.create_family('The Grants Family', '{}'::jsonb)`).split('\n').at(-1)!;
    expect(fid).toMatch(/^[0-9a-f-]{36}$/);
    expect(as(`select name from public.families`).split('\n').at(-1)).toBe('The Grants Family');
    as(`update public.families set name = 'The Renamed Family'`);
    expect(() => as(`update public.families set created_by = null`)).toThrow(/permission denied/);
    expect(as(`select count(*) from public.workspaces`).split('\n').at(-1)).toBe('1');
    as(`insert into public.packages (id, title, origin_kind, content) values ('pkg-grants', 'Pond', 'original', '{}'::jsonb)`);
    as(`update public.packages set title = 'Pond Life' where id = 'pkg-grants'`);
    expect(as(`select title from public.packages`).split('\n').at(-1)).toBe('Pond Life');
    as(`delete from public.packages where id = 'pkg-grants'`);
    as(`insert into public.listings (seller_family, seller_name, title, subjects, grade_min, grade_max, format, price, lessons, condition) values ('${fid}', 'Sam R.', 'Used math set', '{math}', 2, 3, 'print', 12, 30, 'good')`);
    expect(as(`select count(*) from public.listings where seller_family = '${fid}'`).split('\n').at(-1)).toBe('1');
    expect(as(`select count(*) from public.purchases`).split('\n').at(-1)).toBe('0');
    expect(as(`select count(*) from public.my_conversations()`).split('\n').at(-1)).toBe('0');
    expect(() => as(`insert into public.purchases (family_id, listing_id, title, seller, price, funding_source, status) values ('${fid}', 'x', 't', 's', 0, 'out_of_pocket', 'free')`)).toThrow(/permission denied/);
    expect(() => as(`select * from public.coop_class_removals`)).toThrow(/permission denied/);
    // Organizer pages: the public columns for anyone, never the phone.
    expect(q(`set role anon; select count(*) >= 0 from (select display_name, place_name from public.organizer_profiles) x; select count(*) >= 0 from public.programs; select count(*) >= 0 from public.browse_programs(null);`)).toBe('t\nt\nt');
    expect(() => q(`set role anon; select phone from public.organizer_profiles`)).toThrow(/permission denied/);
    expect(() => as(`select phone from public.organizer_profiles`)).toThrow(/permission denied/);
    expect(as(`select array_to_string(public.my_roles(), ',')`).split('\n').at(-1)).toBe('family');
    // Resources: browsing and a program's page signed out; the family's own sign-ups,
    // attendance and bookmarks signed in (written only through functions, bookmarks directly).
    expect(q(`set role anon; select count(*) >= 0 from public.browse_programs(null, '80202'); select count(*) from public.program_detail(gen_random_uuid());`)).toBe('t\n0');
    expect(() => q(`set role anon; select * from public.program_signups`)).toThrow(/permission denied/);
    expect(() => q(`set role anon; select * from public.resource_bookmarks`)).toThrow(/permission denied/);
    expect(as(`select count(*) from public.program_signups`).split('\n').at(-1)).toBe('0');
    expect(as(`select count(*) from public.program_attendance`).split('\n').at(-1)).toBe('0');
    expect(as(`select count(*) from public.program_confirmations`).split('\n').at(-1)).toBe('0');
    as(`insert into public.resource_bookmarks (family_id, ref, created_by) values ('${fid}', 'curated:co-esa', '${uid}')`);
    expect(as(`select ref from public.resource_bookmarks`).split('\n').at(-1)).toBe('curated:co-esa');
    as(`delete from public.resource_bookmarks where ref = 'curated:co-esa'`);
    expect(() => as(`insert into public.program_signups (program_id, family_id, family_label, kids) values (gen_random_uuid(), '${fid}', 'x', '[{"ref":"a","name":"A"}]')`)).toThrow(/permission denied/);
    expect(() => as(`update public.program_attendance set minutes = 600`)).toThrow(/permission denied/);
    const entry = as(`insert into public.programs (lister_kind, family_id, title, schedule, location_kind, location_name, signup_mode) values ('family', '${fid}', 'Swim club', '{"kind":"flexible","notes":"Most Tuesdays"}', 'public_place', 'City pool', 'none') returning id`).split('\n').at(-1)!;
    expect(as(`select status from public.my_shared_entries() where id = '${entry}'`).split('\n').at(-1)).toBe('draft');
  });
});
