// Opt-in PostgreSQL regression: creates its own network-isolated container.
// Never reads connection URLs, project credentials, or existing containers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const enabled = process.env.HOLYHUB_DISPOSABLE_A191_DB === '1';
const read = file => readFileSync(file, 'utf8');
const policyName = 'a191_lister_applications_insert_pending';

test('A-191 application creation and moderation in disposable PostgreSQL', { skip: !enabled }, async t => {
  const migrations = readdirSync('supabase/migrations').filter(name => name.endsWith('_a191_lister_application_insert_review_guard.sql'));
  assert.equal(migrations.length, 1);
  const migration = read(`supabase/migrations/${migrations[0]}`);
  const container = `holyhub-a191-${randomUUID()}`;
  const adult = randomUUID(), other = randomUUID(), unconfirmed = randomUUID(), admin = randomUUID();
  const existingApplication = randomUUID();
  const docker = (args, input) => execFileSync('docker', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  const query = source => spawnSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-X', '-Atq', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], { input: source, encoding: 'utf8' });
  const sql = source => {
    const result = query(source);
    assert.equal(result.status, 0, result.stderr || result.error?.message);
    return result.stdout.trim();
  };
  const asUser = (uid, source, aal = 'aal1', method = 'password') => `begin;
    set local role authenticated;
    set local request.jwt.claims = '${JSON.stringify({ sub: uid, aal, amr: [{ method }] })}';
    ${source}
    rollback;`;
  const insert = (owner = adult, extraColumns = '', extraValues = '') => `insert into public.lister_applications
    (user_id,business_name,contact_name,email,website_or_social,description,category_type${extraColumns})
    values ('${owner}','A191 fixture','Test seller','a191@example.test','https://example.test','Disposable local fixture','Books'${extraValues})`;
  const denied = source => {
    const result = query(source);
    assert.notEqual(result.status, 0, 'write must fail');
    assert.match(result.stderr, /42501:.*row-level security policy/s);
  };
  docker(['run', '-d', '--rm', '--pull=never', '--name', container, '--network', 'none',
    '--label', 'holyhub.disposable-a191=true', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:17']);
  try {
    const info = JSON.parse(docker(['inspect', container]))[0];
    assert.equal(info.HostConfig.NetworkMode, 'none');
    assert.equal(info.HostConfig.Binds, null);
    assert.equal(Object.keys(info.HostConfig.PortBindings ?? {}).length, 0);
    assert.equal(info.Config.Labels['holyhub.disposable-a191'], 'true');
    for (let attempt = 0; ; attempt++) {
      try { docker(['exec', container, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']); break; }
      catch { if (attempt >= 100) throw new Error('Disposable PostgreSQL unavailable'); await new Promise(resolve => setTimeout(resolve, 100)); }
    }
    sql(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key, raw_user_meta_data jsonb default '{}');
      create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
      create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
      grant usage on schema auth to authenticated;
      ${read('supabase/migrations/001_stage1_foundation.sql')}
      ${read('supabase/migrations/002_lister_applications.sql')}
      ${read('supabase/migrations/007_lister_review_workflow.sql')}
      ${read('supabase/migrations/20261026230750_c2_admin_aal2.sql')}
      ${read('.c13-approved-artifacts/20261028222500_c13_age_assurance.sql')}
      insert into auth.users(id,raw_user_meta_data) values
        ('${adult}','{"age_18_plus_confirmed":true}'),('${other}','{"age_18_plus_confirmed":true}'),
        ('${unconfirmed}','{}'),('${admin}','{"age_18_plus_confirmed":true}');
      insert into public.user_roles(user_id,role) values('${admin}','admin');
      ${insert(other, ',id', `,'${existingApplication}'`)};`);

    // Replay the exact C13 helper/profile/application DDL from the pinned artifact.
    // Other tables/Storage are outside this fixture; no substitute adult helper.
    const guards = read('.c13-approved-artifacts/20261030124710_c13_adult_mutation_guards.sql');
    const start = guards.indexOf('-- A-173:');
    const end = guards.indexOf('create policy c13_adult_insert on public.lister_storefronts');
    assert.ok(start >= 0 && end > start);
    sql(guards.slice(start, end));

    await t.test('fixture reproduces the pre-fix forged-status gap locally', () => {
      assert.equal(sql(asUser(adult, `${insert(adult, ',status', ",'approved'")} returning status;`)), 'approved');
    });
    const snapshot = () => sql(`select jsonb_build_object(
      'rows',(select jsonb_agg(to_jsonb(a) order by id) from public.lister_applications a),
      'policies',(select jsonb_agg(jsonb_build_object('name',polname,'permissive',polpermissive,'command',polcmd,'roles',polroles,'using',pg_get_expr(polqual,polrelid),'check',pg_get_expr(polwithcheck,polrelid)) order by polname) from pg_policy where polrelid='public.lister_applications'::regclass and polname <> '${policyName}'),
      'table_acl',(select relacl from pg_class where oid='public.lister_applications'::regclass),
      'column_acls',(select jsonb_agg(jsonb_build_object('column',attname,'acl',attacl) order by attnum) from pg_attribute where attrelid='public.lister_applications'::regclass and attnum>0 and not attisdropped));`);
    const before = snapshot();
    sql(migration);

    await t.test('migration adds only the restrictive authenticated INSERT guard', () => {
      assert.equal(snapshot(), before, 'existing rows, policies and grants must stay unchanged');
      assert.equal(sql(`select polpermissive::text || '|' || polcmd::text || '|' || (polroles=array['authenticated'::regrole::oid])::text from pg_policy where polrelid='public.lister_applications'::regclass and polname='${policyName}';`), 'false|a|true');
    });
    for (const explicit of [false, true]) await t.test(`adult own pending application succeeds (${explicit ? 'explicit status' : 'default status'})`, () => {
      const statement = explicit ? insert(adult, ',status', ",'pending'") : insert();
      assert.equal(sql(asUser(adult, `${statement} returning status::text || '|' || (reviewed_at is null)::text || '|' || (rejection_reason is null)::text;`)), 'pending|true|true');
    });
    for (const status of ['approved', 'rejected']) await t.test(`forged ${status} INSERT fails`, () => denied(asUser(adult, `${insert(adult, ',status', `,'${status}'`)};`)));
    for (const [columns, values] of [[',reviewed_at', ',now()'], [',rejection_reason', ",'Fabricated review'"], [',reviewed_at,rejection_reason', ",now(),'Fabricated review'"]]) {
      await t.test(`forged ${columns.slice(1)} fails even with pending status`, () => denied(asUser(adult, `${insert(adult, columns, values)};`)));
    }
    await t.test('cross-owner creation fails', () => denied(asUser(adult, `${insert(unconfirmed)};`)));
    await t.test('unconfirmed adult creation fails', () => denied(asUser(unconfirmed, `${insert(unconfirmed)};`)));
    await t.test('editable metadata cannot bypass protected adult confirmation', () => {
      denied(`begin; update auth.users set raw_user_meta_data='{"age_18_plus_confirmed":true}' where id='${unconfirmed}';
        set local role authenticated; set local request.jwt.claims='${JSON.stringify({ sub: unconfirmed, aal: 'aal1' })}'; ${insert(unconfirmed)}; rollback;`);
    });
    await t.test('customer cannot moderate an existing application', () => {
      assert.equal(sql(asUser(other, `update public.lister_applications set status='approved' where id='${existingApplication}' returning id;`)), '');
    });
    await t.test('admin without TOTP AAL2 cannot moderate', () => {
      assert.equal(sql(asUser(admin, `update public.lister_applications set status='approved' where id='${existingApplication}' returning id;`)), '');
    });
    for (const decision of ['approved', 'rejected']) await t.test(`TOTP AAL2 admin can set ${decision} and review metadata`, () => {
      const reason = decision === 'rejected' ? "'Local fixture feedback'" : 'null';
      assert.equal(sql(asUser(admin, `update public.lister_applications set status='${decision}', reviewed_at=now(), rejection_reason=${reason},updated_at=now() where id='${existingApplication}' returning status;`, 'aal2', 'totp')), decision);
    });
    await t.test('INSERT policy does not constrain later admin status transitions', () => {
      assert.equal(sql(asUser(admin, `
        update public.lister_applications set status='approved',reviewed_at=now() where id='${existingApplication}';
        update public.lister_applications set status='rejected',rejection_reason='Local fixture feedback' where id='${existingApplication}';
        update public.lister_applications set status='pending',reviewed_at=null,rejection_reason=null where id='${existingApplication}' returning status;`, 'aal2', 'totp')), 'pending');
    });
    await t.test('new INSERT guard still applies to authenticated admins', () => denied(asUser(admin, `${insert(admin, ',status', ",'approved'")};`, 'aal2', 'totp')));
    await t.test('tests leave baseline fixture rows and security definitions unchanged', () => assert.equal(snapshot(), before));
  } finally {
    docker(['rm', '-f', container]);
  }
});
