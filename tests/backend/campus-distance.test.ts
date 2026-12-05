import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { localStatus } from '../../scripts/backend/local-status.mjs';

// FR14 / NFR5 direct-request checks for straight-line Haversine campus distance.
// Accounts, listings, and synthetic campus reference points are created here and removed afterwards.
const status = localStatus();
const url: string = status.API_URL;
const key: string = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
const admin = createClient(url, status.SERVICE_ROLE_KEY ?? status.SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const users: string[] = [];

function sql(query: string) {
  return execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_tinir', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At'],
    { input: query, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim();
}
function client(): SupabaseClient {
  const memory = new Map<string, string>();
  return createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storage: {
        getItem: (k) => memory.get(k) ?? null,
        setItem: (k, v) => { memory.set(k, v); },
        removeItem: (k) => { memory.delete(k); },
      },
    },
  });
}
async function member(role: 'student' | 'owner') {
  const email = `tinir-dist-${role}-${randomUUID()}@example.test`;
  const password = `Pw1-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      role,
      full_name: `Fictional ${role}`,
      ...(role === 'owner' ? { contact_number: '0917 555 0199' } : {}),
    },
  });
  if (error) throw error;
  users.push(data.user.id);
  const c = client();
  const login = await c.auth.signInWithPassword({ email, password });
  if (login.error) throw login.error;
  return { id: data.user.id, client: c };
}
async function readDistance(c: SupabaseClient, id: string, campusId: string): Promise<{ code: string; data?: Record<string, unknown> }> {
  const { data, error } = await c.rpc('tinir_read', { operation: 'distance', args: { id, campus_id: campusId } });
  if (error) {
    try { return { code: (JSON.parse(error.message) as { code: string }).code }; }
    catch { return { code: `DB_${error.code}` }; }
  }
  return { code: 'OK', data: data as Record<string, unknown> };
}

let guest: SupabaseClient;
let student: Awaited<ReturnType<typeof member>>;
let unverifiedStudent: Awaited<ReturnType<typeof member>>;
let owner: Awaited<ReturnType<typeof member>>;
const listingIds = {
  samePoint: randomUUID(),
  nearby: randomUUID(),
  equator: randomUUID(),
  draft: randomUUID(),
  archived: randomUUID(),
};
const campusIds = {
  refA: randomUUID(),
  equator: randomUUID(),
};

beforeAll(async () => {
  guest = client();
  [student, unverifiedStudent, owner] = await Promise.all([member('student'), member('student'), member('owner')]);
  sql(`
    UPDATE auth.users SET email_confirmed_at = NULL WHERE id = '${unverifiedStudent.id}';
    INSERT INTO app_private.campuses(id, name, latitude, longitude) VALUES
      ('${campusIds.refA}', 'Synthetic Campus Alpha', 10.64, 122.23),
      ('${campusIds.equator}', 'Synthetic Campus Equator', 0, 1);
    INSERT INTO app_private.listings(
      id, owner_id, title, property_type, address, latitude, longitude, status, last_confirmed_at
    ) VALUES
      ('${listingIds.samePoint}', '${owner.id}', 'Same-point room', 'room', 'Synthetic St 1', 10.64, 122.23, 'published', now()),
      ('${listingIds.nearby}', '${owner.id}', 'Nearby room', 'room', 'Synthetic St 2', 10.65, 122.24, 'published', now()),
      ('${listingIds.equator}', '${owner.id}', 'Equator room', 'room', 'Synthetic St 3', 0, 0, 'published', now()),
      ('${listingIds.draft}', '${owner.id}', 'Draft room', 'room', 'Synthetic St 4', 10.64, 122.23, 'draft', null),
      ('${listingIds.archived}', '${owner.id}', 'Archived room', 'room', 'Synthetic St 5', 10.64, 122.23, 'archived', now());
  `);
}, 60000);

afterAll(async () => {
  const userList = users.map((id) => `'${id}'`).join(',');
  if (userList) {
    sql(`
      DELETE FROM app_private.listings WHERE owner_id IN (${userList});
      DELETE FROM app_private.request_limits WHERE actor_id IN (${userList});
    `);
  }
  sql(`DELETE FROM app_private.campuses WHERE id IN ('${campusIds.refA}', '${campusIds.equator}');`);
  for (const id of users) await admin.auth.admin.deleteUser(id);
}, 30000);

describe('campus distance (FR14 / NFR5)', () => {
  it('lists configured campuses ordered by name', async () => {
    const { data, error } = await student.client.rpc('tinir_read', { operation: 'campuses', args: {} });
    expect(error).toBeNull();
    const list = (data as { id: string; name: string }[]).filter((c) => c.id === campusIds.refA || c.id === campusIds.equator);
    expect(list.map((c) => c.name)).toEqual(['Synthetic Campus Alpha', 'Synthetic Campus Equator']);
  });

  it('returns 0 km for identical coordinates and known two-decimal Haversine distances', async () => {
    expect(await readDistance(student.client, listingIds.samePoint, campusIds.refA)).toEqual({
      code: 'OK',
      data: { campus_id: campusIds.refA, distance_km: 0, method: 'straight_line' },
    });
    expect(await readDistance(student.client, listingIds.nearby, campusIds.refA)).toEqual({
      code: 'OK',
      data: { campus_id: campusIds.refA, distance_km: 1.56, method: 'straight_line' },
    });
    expect(await readDistance(student.client, listingIds.equator, campusIds.equator)).toEqual({
      code: 'OK',
      data: { campus_id: campusIds.equator, distance_km: 111.19, method: 'straight_line' },
    });
    expect(sql('SELECT app_private.distance_km(10, 120, 11, 120)')).toBe('111.19');
    expect(sql('SELECT app_private.distance_km(NULL, 122.23, 10.64, 122.23) IS NULL')).toBe('t');
    expect(sql('SELECT app_private.distance_km(10.64, NULL, 10.64, 122.23) IS NULL')).toBe('t');
  });

  it('returns CAMPUS_NOT_CONFIGURED for an unknown campus reference', async () => {
    expect(await readDistance(student.client, listingIds.samePoint, randomUUID())).toEqual({
      code: 'OK',
      data: { distance_km: null, reason: 'CAMPUS_NOT_CONFIGURED', method: 'straight_line' },
    });
  });

  it('rejects guest, owner, unverified student, and logged-out session distance requests', async () => {
    expect((await readDistance(guest, listingIds.samePoint, campusIds.refA)).code).toBe('UNAUTHENTICATED');
    expect((await readDistance(owner.client, listingIds.samePoint, campusIds.refA)).code).toBe('FORBIDDEN');
    expect((await readDistance(unverifiedStudent.client, listingIds.samePoint, campusIds.refA)).code).toBe('EMAIL_UNVERIFIED');

    const leaving = await member('student');
    const token = (await leaving.client.auth.getSession()).data.session!.access_token;
    const replay = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    expect((await readDistance(replay, listingIds.samePoint, campusIds.refA)).code).toBe('OK');
    await leaving.client.auth.signOut();
    expect((await readDistance(replay, listingIds.samePoint, campusIds.refA)).code).toBe('UNAUTHENTICATED');
  });

  it('rejects draft, archived, and unknown listings with NOT_FOUND', async () => {
    expect((await readDistance(student.client, listingIds.draft, campusIds.refA)).code).toBe('NOT_FOUND');
    expect((await readDistance(student.client, listingIds.archived, campusIds.refA)).code).toBe('NOT_FOUND');
    expect((await readDistance(student.client, randomUUID(), campusIds.refA)).code).toBe('NOT_FOUND');
  });

  it('enforces valid coordinate bounds on listing updates', async () => {
    for (const bad of [{ latitude: 91 }, { latitude: -91 }, { longitude: 181 }, { longitude: -181 }]) {
      const { data } = await owner.client.rpc('tinir_write', {
        operation: 'update_listing',
        args: { id: listingIds.samePoint, ...bad },
      });
      expect(data).toMatchObject({ error: { code: 'INVALID_INPUT' } });
    }
  });
});
