import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { localStatus } from '../../scripts/backend/local-status.mjs';

// Risk 1 (#34): semester reconfirmation reminders, price-only edit isolation, rollover, and owner-only access
// exercised directly against the HTTP RPC gateway. Accounts, listings, and semesters are synthetic and removed afterwards.
const status = localStatus();
const url: string = status.API_URL;
const key: string = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
const admin = createClient(url, status.SERVICE_ROLE_KEY ?? status.SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const users: string[] = [];
const semesters: string[] = [];

function sql(query: string) {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_tinir', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'],
    { input: query, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}
function client(): SupabaseClient {
  const memory = new Map<string, string>();
  return createClient(url, key, {
    auth: {
      persistSession: true, autoRefreshToken: false, detectSessionInUrl: false,
      storage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => { memory.set(k, v); }, removeItem: (k) => { memory.delete(k); } },
    },
  });
}
async function member(role: 'student' | 'owner') {
  const email = `tinir-reminder-${role}-${randomUUID()}@example.test`;
  const password = `Pw1-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { role, full_name: `Fictional ${role}`, contact_number: '0917 000 0000' },
  });
  if (error) throw error;
  users.push(data.user.id);
  const c = client();
  const login = await c.auth.signInWithPassword({ email, password });
  if (login.error) throw login.error;
  return { id: data.user.id, client: c };
}
type Result = { code: string; data?: unknown };
async function call(c: SupabaseClient, method: 'tinir_read' | 'tinir_write', operation: string, args: object = {}): Promise<Result> {
  const { data, error } = await c.rpc(method, { operation, args });
  if (error) {
    try { return { code: (JSON.parse(error.message) as { code: string }).code }; }
    catch { return { code: error.code === '42501' ? 'NO_EXECUTE' : `DB_${error.code}` }; }
  }
  const failure = (data as { error?: { code: string } } | null)?.error;
  return failure ? { code: failure.code } : { code: 'OK', data };
}

interface ReminderRow {
  listing_id: string;
  semester_id: string;
  title: string;
  created_at: string;
  dismissed_at: string | null;
}

const reminderItems = (result: Result) => (result.data as { items: ReminderRow[] }).items;

let guest: SupabaseClient;
let owner: Awaited<ReturnType<typeof member>>;
let otherOwner: Awaited<ReturnType<typeof member>>;
let unverifiedOwner: Awaited<ReturnType<typeof member>>;
let student: Awaited<ReturnType<typeof member>>;

const publishedId = randomUUID();
const alreadyConfirmedId = randomUUID();
const draftId = randomUUID();
const archivedId = randomUUID();
const firstSemesterId = `test-sem-1-${randomUUID().slice(0, 8)}`;
const nextSemesterId = `test-sem-2-${randomUUID().slice(0, 8)}`;

beforeAll(async () => {
  guest = client();
  [owner, otherOwner, unverifiedOwner, student] = await Promise.all([
    member('owner'), member('owner'), member('owner'), member('student'),
  ]);
  sql(`UPDATE auth.users SET email_confirmed_at=NULL WHERE id='${unverifiedOwner.id}'`);

  semesters.push(firstSemesterId, nextSemesterId);
  sql(`INSERT INTO app_private.semesters(id,starts_at,ends_at) VALUES
    ('${firstSemesterId}', now() - interval '2 days', now() + interval '10 days');
    INSERT INTO app_private.listings(
      id, owner_id, title, property_type, address, description, latitude, longitude,
      price_amount, price_visible, availability_status, status, last_confirmed_at
    ) VALUES
      ('${publishedId}', '${owner.id}', 'Stale published room', 'room', 'Synthetic address', 'Quiet room', 10.7, 122.5,
        350000, true, 'available', 'published', now() - interval '5 days'),
      ('${alreadyConfirmedId}', '${owner.id}', 'Already confirmed room', 'room', 'Synthetic address', 'Fresh room', 10.7, 122.5,
        400000, true, 'available', 'published', now() - interval '1 hour'),
      ('${draftId}', '${owner.id}', 'Draft room', 'room', 'Synthetic address', 'Draft desc', 10.7, 122.5,
        300000, false, 'available', 'draft', now() - interval '5 days'),
      ('${archivedId}', '${owner.id}', 'Archived room', 'room', 'Synthetic address', 'Archived desc', 10.7, 122.5,
        300000, false, 'available', 'archived', now() - interval '5 days');`);

  // Run generation twice to verify deduplication.
  sql('SELECT app_private.generate_reminders(); SELECT app_private.generate_reminders();');
}, 60000);

afterAll(async () => {
  const semList = semesters.map((id) => `'${id}'`).join(',');
  const userList = users.map((id) => `'${id}'`).join(',');
  if (semList) {
    sql(`DELETE FROM app_private.listing_reminders WHERE semester_id IN (${semList});
      DELETE FROM app_private.semesters WHERE id IN (${semList});`);
  }
  if (userList) {
    sql(`DELETE FROM app_private.request_limits WHERE actor_id IN (${userList});
      DELETE FROM app_private.listings WHERE owner_id IN (${userList});`);
  }
  for (const id of users) await admin.auth.admin.deleteUser(id);
}, 30000);

describe('semester reminder access control and isolation (Risk 1, FR5, NFR5)', () => {
  it('rejects guests, students, and unverified owners from reading reminders or reconfirming', async () => {
    expect((await call(guest, 'tinir_read', 'reminders')).code).toBe('UNAUTHENTICATED');
    expect((await call(guest, 'tinir_write', 'reconfirm_listing', { id: publishedId })).code).toBe('NO_EXECUTE');

    expect((await call(student.client, 'tinir_read', 'reminders')).code).toBe('FORBIDDEN');
    expect((await call(student.client, 'tinir_write', 'reconfirm_listing', { id: publishedId })).code).toBe('FORBIDDEN');

    expect((await call(unverifiedOwner.client, 'tinir_read', 'reminders')).code).toBe('EMAIL_UNVERIFIED');
    expect((await call(unverifiedOwner.client, 'tinir_write', 'reconfirm_listing', { id: publishedId })).code).toBe('EMAIL_UNVERIFIED');
  });

  it('prevents another verified owner from seeing or dismissing this owner’s reminders', async () => {
    const otherList = await call(otherOwner.client, 'tinir_read', 'reminders');
    expect(otherList.code).toBe('OK');
    expect(reminderItems(otherList).some((r) => r.listing_id === publishedId)).toBe(false);

    const before = sql(`SELECT last_confirmed_at FROM app_private.listings WHERE id='${publishedId}'`);
    expect((await call(otherOwner.client, 'tinir_write', 'reconfirm_listing', { id: publishedId })).code).toBe('NOT_FOUND');
    expect(sql(`SELECT last_confirmed_at FROM app_private.listings WHERE id='${publishedId}'`)).toBe(before);
    expect(sql(`SELECT dismissed_at IS NULL FROM app_private.listing_reminders WHERE listing_id='${publishedId}' AND semester_id='${firstSemesterId}'`)).toBe('t');
  });
});

describe('semester reminder lifecycle and reconfirmation (Risk 1)', () => {
  it('generates exactly one reminder only for unconfirmed published listings', async () => {
    const list = await call(owner.client, 'tinir_read', 'reminders');
    expect(list.code).toBe('OK');
    const items = reminderItems(list).filter((r) => r.semester_id === firstSemesterId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      listing_id: publishedId,
      semester_id: firstSemesterId,
      title: 'Stale published room',
      dismissed_at: null,
    });
    expect(sql(`SELECT count(*) FROM app_private.listing_reminders WHERE listing_id='${publishedId}' AND semester_id='${firstSemesterId}'`)).toBe('1');
    expect(sql(`SELECT count(*) FROM app_private.listing_reminders WHERE listing_id IN ('${alreadyConfirmedId}','${draftId}','${archivedId}')`)).toBe('0');
  });

  it('does not reconfirm availability or dismiss reminders on a price-only edit', async () => {
    const beforeConfirmed = sql(`SELECT last_confirmed_at FROM app_private.listings WHERE id='${publishedId}'`);
    const edited = await call(owner.client, 'tinir_write', 'update_listing', { id: publishedId, price_amount: 420000 });
    expect(edited.code).toBe('OK');
    expect(sql(`SELECT last_confirmed_at FROM app_private.listings WHERE id='${publishedId}'`)).toBe(beforeConfirmed);

    const list = await call(owner.client, 'tinir_read', 'reminders');
    expect(list.code).toBe('OK');
    expect(reminderItems(list).some((r) => r.listing_id === publishedId && r.semester_id === firstSemesterId)).toBe(true);
  });

  it('rejects reconfirmation for draft and archived listings', async () => {
    expect((await call(owner.client, 'tinir_write', 'reconfirm_listing', { id: draftId })).code).toBe('INVALID_INPUT');
    expect((await call(owner.client, 'tinir_write', 'reconfirm_listing', { id: archivedId })).code).toBe('INVALID_INPUT');
  });

  it('updates last_confirmed_at, preserves unrelated fields, and keeps the reminder dismissed in the same semester', async () => {
    const beforeConfirmed = sql(`SELECT last_confirmed_at FROM app_private.listings WHERE id='${publishedId}'`);
    const reconfirmed = await call(owner.client, 'tinir_write', 'reconfirm_listing', { id: publishedId });
    expect(reconfirmed.code).toBe('OK');
    expect(reconfirmed.data).toMatchObject({
      id: publishedId,
      title: 'Stale published room',
      description: 'Quiet room',
      price_amount: 420000,
      price_visible: true,
      availability_status: 'available',
      status: 'published',
    });

    const afterConfirmed = sql(`SELECT last_confirmed_at FROM app_private.listings WHERE id='${publishedId}'`);
    expect(afterConfirmed).not.toBe(beforeConfirmed);

    // Retrying generation in the same semester must not re-surface the reminder.
    sql('SELECT app_private.generate_reminders();');
    const list = await call(owner.client, 'tinir_read', 'reminders');
    expect(list.code).toBe('OK');
    expect(reminderItems(list).some((r) => r.listing_id === publishedId && r.semester_id === firstSemesterId)).toBe(false);
  });

  it('generates a fresh reminder when a new semester starts after the last confirmation', async () => {
    sql(`UPDATE app_private.listings SET last_confirmed_at = now() - interval '20 days' WHERE id='${publishedId}';
      UPDATE app_private.semesters SET starts_at = now() - interval '30 days', ends_at = now() - interval '10 days' WHERE id='${firstSemesterId}';
      INSERT INTO app_private.semesters(id,starts_at,ends_at) VALUES ('${nextSemesterId}', now() - interval '1 day', now() + interval '10 days');
      SELECT app_private.generate_reminders();`);

    const list = await call(owner.client, 'tinir_read', 'reminders');
    expect(list.code).toBe('OK');
    const items = reminderItems(list).filter((r) => r.listing_id === publishedId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      listing_id: publishedId,
      semester_id: nextSemesterId,
      dismissed_at: null,
    });
  });
});
