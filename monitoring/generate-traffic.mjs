// Génère du trafic réaliste sur Orion CRM pour alimenter les tableaux de bord Kibana
// trafic normal, créations, erreurs volontaires (400, 404) et un pic d'activité.
// Usage : node monitoring/generate-traffic.mjs [url] [nombre de cycles]
// Par défaut, http://localhost:4200 (passage par Nginx, donc logs front et back) et 3 cycles.

const BASE_URL = process.argv[2] ?? 'http://localhost:4200';
const CYCLES = Number(process.argv[3] ?? 3);
const PEAK_REQUESTS = 300;
const PEAK_CONCURRENCY = 30;

const stats = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const randomId = () => crypto.randomUUID();

async function call(method, path, body) {
  try {
    const res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    stats.set(res.status, (stats.get(res.status) ?? 0) + 1);
    const text = await res.text();
    return { status: res.status, data: text ? safeJson(text) : null };
  } catch (error) {
    stats.set('erreur réseau', (stats.get('erreur réseau') ?? 0) + 1);
    return { status: 0, data: null, error };
  }
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function createData(cycle) {
  const organizations = [];
  for (let i = 0; i < 3; i++) {
    const { data } = await call('POST', '/api/organizations', {
      name: `Entreprise ${cycle}-${i} ${Date.now()}`,
      industry: ['Aéronautique', 'Santé', 'Logiciel'][i],
      website: 'https://example.com',
    });
    if (data?.id) organizations.push(data.id);
  }
  const contacts = [];
  for (let i = 0; i < 6; i++) {
    const { data } = await call('POST', '/api/contacts', {
      firstName: `Prénom${i}`,
      lastName: `Nom${cycle}`,
      email: `contact-${cycle}-${i}-${Date.now()}@example.com`,
      position: 'Responsable achats',
      organizationId: organizations[i % organizations.length],
    });
    if (data?.id) contacts.push(data.id);
  }
  return { organizations, contacts };
}

async function normalTraffic({ organizations, contacts }) {
  for (let i = 0; i < 10; i++) {
    await call('GET', '/');
    await call('GET', '/api/organizations');
    await call('GET', '/api/contacts');
    await call('GET', '/api/contacts/stats');
    await call('GET', '/api/organizations/stats');
    if (contacts.length) await call('GET', `/api/contacts/${contacts[i % contacts.length]}`);
    if (organizations.length) await call('GET', `/api/organizations/${organizations[i % organizations.length]}`);
    await sleep(200);
  }
}

async function errorTraffic() {
  // 400, données invalides
  await call('POST', '/api/contacts', { firstName: 'Sans', lastName: 'Email' });
  await call('POST', '/api/contacts', { firstName: 'Email', lastName: 'Invalide', email: 'pas-un-email' });
  await call('POST', '/api/organizations', { name: '' });
  // 404, ressources ou routes inexistantes
  await call('GET', `/api/contacts/${randomId()}`);
  await call('GET', `/api/organizations/${randomId()}`);
  await call('DELETE', `/api/contacts/${randomId()}`);
  await call('GET', '/api/factures');
}

async function peak() {
  const paths = ['/api/contacts', '/api/organizations', '/api/contacts/stats', '/'];
  let sent = 0;
  while (sent < PEAK_REQUESTS) {
    const batch = [];
    for (let i = 0; i < PEAK_CONCURRENCY && sent < PEAK_REQUESTS; i++, sent++) {
      batch.push(call('GET', paths[sent % paths.length]));
    }
    await Promise.all(batch);
  }
}

async function cleanup({ contacts }) {
  // Quelques suppressions (204)
  for (const id of contacts.slice(0, 2)) {
    await call('DELETE', `/api/contacts/${id}`);
  }
}

console.log(`Trafic vers ${BASE_URL}, ${CYCLES} cycle(s)`);
for (let cycle = 1; cycle <= CYCLES; cycle++) {
  console.log(`Cycle ${cycle}/${CYCLES}`);
  const created = await createData(cycle);
  await normalTraffic(created);
  await errorTraffic();
  console.log(`  pic de ${PEAK_REQUESTS} requêtes`);
  await peak();
  await cleanup(created);
  await sleep(2000);
}

console.log('Requêtes par code HTTP');
for (const [status, count] of [...stats.entries()].sort()) {
  console.log(`  ${status}  ${count}`);
}
