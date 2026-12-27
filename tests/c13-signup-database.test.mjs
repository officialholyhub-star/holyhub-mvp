// Opt-in real PostgreSQL tests. Never consume URLs, project keys or existing DBs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const enabled = process.env.HOLYHUB_DISPOSABLE_C13_DB === '1';
const read = path => readFileSync(path, 'utf8');
const migrations = readdirSync('supabase/migrations').filter(n => n.endsWith('_c13_require_signup_adult_declaration.sql'));
const permissionMigrations = readdirSync('supabase/migrations').filter(n => n.endsWith('_c13_age_confirmation_service_permissions.sql'));

test('C13 signup declaration in disposable network-isolated PostgreSQL', { skip: !enabled }, async t => {
  assert.equal(migrations.length, 1);
  assert.equal(permissionMigrations.length, 1);
  const migration = read(`supabase/migrations/${migrations[0]}`);
  const container = `holyhub-c13-signup-${randomUUID()}`;
  const docker = (args, input) => execFileSync('docker', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const sql = source => docker(['exec', '-i', container, 'psql', '-U', 'postgres', '-X', '-Atq', '-v', 'ON_ERROR_STOP=1'], source);
  const quote = value => `'${value.replaceAll("'", "''")}'`;
  const insert = (id, metadata) => `insert into auth.users(id,raw_user_meta_data) values('${id}',${metadata});`;
  // No network, published ports, host mounts or pulls. Only synthetic data.
  docker(['run', '-d', '--rm', '--pull=never', '--name', container, '--network', 'none',
    '--label', 'holyhub.disposable-c13-signup=true', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:17']);
  try {
    const info = JSON.parse(docker(['inspect', container]))[0];
    assert.equal(info.HostConfig.NetworkMode, 'none');
    assert.equal(info.HostConfig.Binds, null);
    assert.equal(info.HostConfig.PortBindings && Object.keys(info.HostConfig.PortBindings).length, 0);
    assert.equal(info.Config.Labels['holyhub.disposable-c13-signup'], 'true');
    for (let i = 0; ; i++) {
      try { docker(['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']); break; }
      catch { if (i > 200) throw new Error('Disposable PostgreSQL did not start'); await new Promise(r => setTimeout(r, 100)); }
    }
    // Minimal Auth table models INSERT vs UPDATE; no GoTrue/mail service involved.
    sql(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key, raw_user_meta_data jsonb default '{}',
        email_confirmed_at timestamptz, recovery_token text, encrypted_password text);
      create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
      create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
      grant usage on schema auth to authenticated;
      ${read('supabase/migrations/001_stage1_foundation.sql')}
      ${read('supabase/migrations/20261026230750_c2_admin_aal2.sql')}`);
    const existing = randomUUID(), confirmed = randomUUID();
    sql(insert(existing, "'{}'::jsonb"));
    sql(read('.c13-approved-artifacts/20261028222500_c13_age_assurance.sql'));
    sql(insert(confirmed, `'${JSON.stringify({ age_18_plus_confirmed: true })}'::jsonb`));
    sql(`insert into public.user_roles(user_id,role) values('${existing}','admin');
      grant select(id,full_name) on public.profiles to service_role;`);
    const snapshot = () => sql(`select jsonb_build_object(
      'users',(select jsonb_agg(to_jsonb(u) order by id) from auth.users u),
      'profiles',(select jsonb_agg(to_jsonb(p) order by id) from public.profiles p),
      'roles',(select jsonb_agg(to_jsonb(r) order by user_id,role) from public.user_roles r));`);
    const before = snapshot();
    const triggerBefore = sql("select pg_get_triggerdef(oid) from pg_trigger where tgname='on_auth_user_created'");
    sql(migration);

    await t.test('migration leaves existing accounts, declarations, roles and trigger unchanged', () => {
      assert.equal(snapshot(), before);
      assert.equal(sql("select pg_get_triggerdef(oid) from pg_trigger where tgname='on_auth_user_created'"), triggerBefore);
    });
    await t.test('boolean true creates one profile/customer role with database timestamp', () => {
      const id = randomUUID();
      sql(insert(id, `'${JSON.stringify({ age_18_plus_confirmed: true, full_name: ' Alex ', age_18_plus_confirmed_at: 'infinity', role: 'admin' })}'::jsonb`));
      assert.equal(sql(`select full_name='Alex' and isfinite(age_18_plus_confirmed_at)
        and age_18_plus_confirmed_at=created_at from public.profiles where id='${id}'`), 't');
      assert.equal(sql(`select string_agg(role::text,',') from public.user_roles where user_id='${id}'`), 'customer');
    });
    const invalid = [null, {}, { age_18_plus_confirmed: false }, { age_18_plus_confirmed: 'true' },
      { age_18_plus_confirmed: null }, { age_18_plus_confirmed: 1 }, { age_18_plus_confirmed: 0 },
      { age_18_plus_confirmed: 'TRUE' }, { age_18_plus_confirmed: 'on' }, { age_18_plus_confirmed: '' },
      { age_18_plus_confirmed: [] }, { age_18_plus_confirmed: [true] }, { age_18_plus_confirmed: {} },
      { age_18_plus_confirmed: { value: true } }, true, 'true', [], [{ age_18_plus_confirmed: true }]];
    for (const metadata of ['NULL', ...invalid.map(v => `${quote(JSON.stringify(v))}::jsonb`)]) {
      await t.test(`reject ${metadata} without Auth/profile/role residue`, () => {
        const before = snapshot();
        assert.throws(() => sql(insert(randomUUID(), metadata)), /explicit 18\+ self-declaration/);
        assert.equal(snapshot(), before);
      });
    }
    await t.test('syntactically invalid JSON is rejected without side effects', () => {
      const before = snapshot();
      assert.throws(() => sql(insert(randomUUID(), `'{"age_18_plus_confirmed":tru}'::jsonb`)), /invalid input syntax for type json/);
      assert.equal(snapshot(), before);
    });
    await t.test('one invalid row rolls back earlier valid signup and unrelated writes in the transaction', () => {
      const before = snapshot();
      assert.throws(() => sql(`begin;
        update public.profiles set full_name='must roll back' where id='${existing}';
        ${insert(randomUUID(), `'{"age_18_plus_confirmed":true}'::jsonb`)}
        ${insert(randomUUID(), "'{}'::jsonb")}
        commit;`), /explicit 18\+ self-declaration/);
      assert.equal(snapshot(), before);
    });
    await t.test('validation occurs before profile and customer-role inserts', () => {
      // Sequences are nontransactional: detect attempted inserts even on rollback.
      sql(`create sequence profile_attempts; create sequence role_attempts;
        create function public.test_profile_attempt() returns trigger language plpgsql as $$ begin perform nextval('profile_attempts'); return new; end $$;
        create function public.test_role_attempt() returns trigger language plpgsql as $$ begin perform nextval('role_attempts'); return new; end $$;
        create trigger test_profile_attempt before insert on public.profiles for each row execute function public.test_profile_attempt();
        create trigger test_role_attempt before insert on public.user_roles for each row execute function public.test_role_attempt();`);
      assert.throws(() => sql(insert(randomUUID(), "'{}'::jsonb")), /explicit 18\+ self-declaration/);
      assert.equal(sql('select is_called from profile_attempts'), 'f');
      assert.equal(sql('select is_called from role_attempts'), 'f');
    });
    await t.test('existing-user confirmation/recovery/password and metadata updates do not re-run signup checks', () => {
      const profileBefore = sql(`select row_to_json(p) from public.profiles p where id='${confirmed}'`);
      for (const id of [existing, confirmed]) {
        sql(`update auth.users set email_confirmed_at=now(), recovery_token='synthetic',
          encrypted_password='synthetic-hash', raw_user_meta_data='{}' where id='${id}';
          update auth.users set raw_user_meta_data='{"age_18_plus_confirmed":true}' where id='${id}';`);
      }
      assert.equal(sql(`select age_18_plus_confirmed_at is null from public.profiles where id='${existing}'`), 't');
      assert.equal(sql(`select row_to_json(p) from public.profiles p where id='${confirmed}'`), profileBefore);
      assert.equal(sql('select count(*) from auth.users where email_confirmed_at is not null and recovery_token=\'synthetic\' and encrypted_password=\'synthetic-hash\''), '2');
    });
    // SQL equivalent of update(...).eq(id).eq(account_status).is(age,null).select(id).
    const confirm = () => sql(`begin; set local role service_role;
      update public.profiles set age_18_plus_confirmed_at=now()
      where id='${existing}' and account_status='active' and age_18_plus_confirmed_at is null
      returning id; commit;`);
    await t.test('confirmation reproduces staging permission failure; new grants fix only required columns', () => {
      const before = snapshot();
      const browserAcl = () => sql(`select jsonb_agg(jsonb_build_object('role',r,'column',a.attname,
        'select',has_column_privilege(r,'public.profiles',a.attname,'SELECT'),
        'insert',has_column_privilege(r,'public.profiles',a.attname,'INSERT'),
        'update',has_column_privilege(r,'public.profiles',a.attname,'UPDATE')) order by r,a.attname)
        from unnest(array['anon','authenticated']) r cross join pg_attribute a
        where a.attrelid='public.profiles'::regclass and a.attnum>0 and not a.attisdropped`);
      const aclBefore = browserAcl();
      assert.throws(confirm, /permission denied/);
      assert.equal(snapshot(), before);
      sql(read(`supabase/migrations/${permissionMigrations[0]}`));
      assert.equal(snapshot(), before, 'grant migration must not change account data');
      assert.equal(browserAcl(), aclBefore, 'browser privileges must remain identical');
      for (const column of ['id', 'account_status', 'age_18_plus_confirmed_at']) {
        assert.equal(sql(`select has_column_privilege('service_role','public.profiles','${column}','SELECT')`), 't');
      }
      const updated = sql(`select string_agg(attname,',' order by attname) from pg_attribute
        where attrelid='public.profiles'::regclass and attnum>0 and not attisdropped
        and has_column_privilege('service_role','public.profiles',attname,'UPDATE')`);
      assert.equal(updated, 'age_18_plus_confirmed_at');
      for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        assert.equal(sql(`select has_table_privilege('service_role','public.profiles','${privilege}')`), 'f');
      }
      assert.throws(() => sql(`begin; set local role service_role;
        update public.profiles set account_status='active' where id='${existing}'; commit;`), /permission denied/);
    });
    await t.test('confirmation filters reject inactive/missing accounts before confirming the active identity', () => {
      for (const status of ['suspended', 'closed']) {
        sql(`update public.profiles set account_status='${status}' where id='${existing}'`);
        assert.equal(confirm(), '');
        assert.equal(sql(`select age_18_plus_confirmed_at is null from public.profiles where id='${existing}'`), 't');
      }
      sql(`update public.profiles set account_status='active' where id='${existing}'`);
      assert.equal(sql(`begin; set local role service_role; update public.profiles
        set age_18_plus_confirmed_at=now() where id='${randomUUID()}' and account_status='active'
        and age_18_plus_confirmed_at is null returning id; commit;`), '');
    });
    await t.test('anon/authenticated cannot update age; server confirmation returns own ID and preserves timestamp on retry', () => {
      assert.equal(sql("select has_column_privilege('authenticated','public.profiles','age_18_plus_confirmed_at','UPDATE')"), 'f');
      assert.equal(sql("select has_column_privilege('authenticated','public.profiles','full_name','UPDATE')"), 't');
      for (const role of ['anon', 'authenticated']) {
        assert.equal(sql(`select has_column_privilege('${role}','public.profiles','age_18_plus_confirmed_at','UPDATE')`), 'f');
        assert.throws(() => sql(`begin; set local role ${role};
          select set_config('request.jwt.claims','{"sub":"${existing}","aal":"aal2","amr":[{"method":"totp"}]}',true);
          update public.profiles set age_18_plus_confirmed_at=now() where id='${existing}'; commit;`), /permission denied/);
      }
      const otherBefore = sql(`select row_to_json(p) from public.profiles p where id='${confirmed}'`);
      assert.equal(confirm(), existing);
      const timestamp = sql(`select age_18_plus_confirmed_at from public.profiles where id='${existing}'`);
      assert.ok(Number.isFinite(Date.parse(timestamp)));
      assert.equal(confirm(), '');
      assert.equal(sql(`select age_18_plus_confirmed_at from public.profiles where id='${existing}'`), timestamp);
      assert.equal(sql(`select row_to_json(p) from public.profiles p where id='${confirmed}'`), otherBefore);
    });
    await t.test('admin MFA authorization and trigger security properties remain intact', () => {
      const admin = aal => sql(`begin; set local role authenticated;
        select set_config('request.jwt.claims','{"sub":"${existing}","aal":"${aal}","amr":[{"method":"totp"}]}',true);
        select private.has_role('admin'); rollback;`).split('\n').at(-1);
      assert.equal(admin('aal1'), 'f'); assert.equal(admin('aal2'), 't');
      for (const role of ['anon', 'authenticated']) {
        assert.equal(sql(`select has_function_privilege('${role}','public.handle_new_user()','EXECUTE')`), 'f');
      }
      assert.equal(sql("select prosecdef and proconfig @> array['search_path=\"\"'] from pg_proc where oid='public.handle_new_user()'::regprocedure"), 't');
    });
    await t.test('missing C13 prerequisite aborts migration without replacing trigger function', () => {
      const before = sql("select pg_get_functiondef('public.handle_new_user()'::regprocedure)");
      sql('alter table public.profiles drop column age_18_plus_confirmed_at');
      assert.throws(() => sql(migration), /C13 prerequisite missing/);
      assert.equal(sql("select pg_get_functiondef('public.handle_new_user()'::regprocedure)"), before);
    });
  } finally {
    docker(['rm', '-f', container]);
  }
});
