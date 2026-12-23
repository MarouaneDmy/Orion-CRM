// Rapport détaillé SonarQube Cloud d'Orion CRM
// Problèmes ouverts (avec leur règle), Security Hotspots, et fichiers les plus complexes
// avec leur couverture. Utilise l'API publique de SonarQube Cloud (projet public).
//
// Usage (depuis la racine du dépôt)
//   node monitoring/sonar-report.mjs
// Variable facultative
//   SONAR_PROJECT_KEY  clé du projet (défaut MarouaneDmy_Orion-CRM)

const KEY = process.env.SONAR_PROJECT_KEY ?? 'MarouaneDmy_Orion-CRM';
const API = 'https://sonarcloud.io/api';

async function sonar(path) {
  const res = await fetch(`${API}${path}`);
  if (!res.ok) throw new Error(`SonarQube ${path} a répondu ${res.status}. Vérifiez SONAR_PROJECT_KEY (${KEY}).`);
  return res.json();
}

const file = (component) => component.replace(`${KEY}:`, '');
const out = [];
const line = (text = '') => out.push(text);

// Problèmes ouverts
const issues = await sonar(
  `/issues/search?componentKeys=${KEY}&resolved=false&ps=500&additionalFields=rules&s=SEVERITY&asc=false`,
);
const ruleNames = Object.fromEntries((issues.rules ?? []).map((r) => [r.key, r.name]));

line(`# Rapport SonarQube Cloud, ${KEY}`);
line();
line(`## Problèmes ouverts (${issues.total})`);
line();
const byType = {};
for (const i of issues.issues) byType[i.type] = (byType[i.type] ?? 0) + 1;
line(`Par type ${Object.entries(byType).map(([t, n]) => `${t} ${n}`).join(', ') || 'aucun'}`);
line();
line('| Type | Gravité | Qualité impactée | Règle | Fichier | Ligne | Message |');
line('|---|---|---|---|---|---|---|');
for (const i of issues.issues) {
  const impacts = (i.impacts ?? []).map((x) => `${x.softwareQuality} ${x.severity}`).join(', ');
  line(
    `| ${i.type} | ${i.severity} | ${impacts} | ${i.rule} ${ruleNames[i.rule] ?? ''} | ${file(i.component)} | ${i.line ?? ''} | ${i.message} |`,
  );
}

// Security Hotspots
line();
const hotspots = await sonar(`/hotspots/search?projectKey=${KEY}&ps=100`);
line(`## Security Hotspots (${hotspots.paging?.total ?? hotspots.hotspots.length})`);
line();
if (hotspots.hotspots.length) {
  line('| Probabilité | Catégorie | Statut | Fichier | Ligne | Message |');
  line('|---|---|---|---|---|---|');
  for (const h of hotspots.hotspots) {
    line(`| ${h.vulnerabilityProbability} | ${h.securityCategory} | ${h.status} | ${file(h.component)} | ${h.line ?? ''} | ${h.message} |`);
  }
} else {
  line('Aucun Security Hotspot.');
}

// Fichiers les plus complexes
line();
const metrics = 'ncloc,complexity,cognitive_complexity,coverage,duplicated_lines_density';
const tree = await sonar(
  `/measures/component_tree?component=${KEY}&metricKeys=${metrics}&qualifiers=FIL&ps=500`,
);
const files = tree.components.map((c) => {
  const m = Object.fromEntries(c.measures.map((x) => [x.metric, x.value]));
  return {
    path: c.path,
    ncloc: Number(m.ncloc ?? 0),
    complexity: Number(m.complexity ?? 0),
    cognitive: Number(m.cognitive_complexity ?? 0),
    coverage: m.coverage ?? 'n/a',
    duplication: m.duplicated_lines_density ?? '0.0',
  };
});
files.sort((a, b) => b.cognitive - a.cognitive || b.complexity - a.complexity);

line('## Fichiers les plus complexes');
line();
line('| Fichier | Lignes de code | Complexité cyclomatique | Complexité cognitive | Couverture | Duplication |');
line('|---|---|---|---|---|---|');
for (const f of files.slice(0, 15)) {
  line(`| ${f.path} | ${f.ncloc} | ${f.complexity} | ${f.cognitive} | ${f.coverage} % | ${f.duplication} % |`);
}

const covered = files.filter((f) => f.coverage !== 'n/a' && Number(f.coverage) > 0).length;
line();
line(`${files.length} fichiers analysés, ${covered} avec une couverture non nulle.`);

console.log(out.join('\n'));
