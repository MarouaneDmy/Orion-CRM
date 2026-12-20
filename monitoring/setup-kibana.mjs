// Crée dans Kibana la vue de données (data view) sur les index orion-crm-logs-*
// et la définit par défaut. À lancer une fois, après le démarrage de la stack ELK.
// Usage : node monitoring/setup-kibana.mjs [url de Kibana]

const KIBANA_URL = process.argv[2] ?? process.env.KIBANA_URL ?? 'http://localhost:5601';
const DATA_VIEW_ID = 'orion-crm-logs';

async function kibana(path, body) {
  const res = await fetch(`${KIBANA_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'kbn-xsrf': 'true' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`${path} a répondu ${res.status} ${await res.text()}`);
  }
  return res.json();
}

await kibana('/api/data_views/data_view', {
  override: true,
  data_view: {
    id: DATA_VIEW_ID,
    title: 'orion-crm-logs-*',
    name: 'Orion CRM logs',
    timeFieldName: '@timestamp',
  },
});

await kibana('/api/data_views/default', { data_view_id: DATA_VIEW_ID, force: true });

console.log(`Vue de données "Orion CRM logs" créée dans ${KIBANA_URL}`);
console.log('Ouvrez Kibana > Discover pour voir les logs.');
