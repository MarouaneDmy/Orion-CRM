// Calcul des métriques DORA et des KPI d'Orion CRM
//
// Sources
//   Pipeline (CI/CD)  historique GitHub Actions et pull requests (API publique GitHub)
//   Qualité           mesures SonarQube Cloud (API publique, projet public)
//   Application       logs centralisés dans Elasticsearch (stack ELK locale, facultatif)
//
// Usage (depuis la racine du dépôt)
//   node monitoring/dora-metrics.mjs
// Variables facultatives
//   GITHUB_REPO        dépôt analysé (défaut MarouaneDmy/Orion-CRM)
//   GITHUB_TOKEN       jeton GitHub en lecture, seulement si la limite de 60 appels/heure est atteinte
//   SONAR_PROJECT_KEY  clé du projet SonarQube Cloud (défaut MarouaneDmy_Orion-CRM)
//   ES_URL             URL d'Elasticsearch (défaut http://localhost:9200)
//   ELK_PERIOD         période analysée dans les logs (défaut 24h)
//   MAX_RUNS           nombre d'exécutions analysées en détail (défaut 30)
//
// Le rapport est affiché en Markdown et enregistré dans dora-report.json.

import { writeFileSync } from 'node:fs';

const REPO = process.env.GITHUB_REPO ?? 'MarouaneDmy/Orion-CRM';
const TOKEN = process.env.GITHUB_TOKEN;
const SONAR_KEY = process.env.SONAR_PROJECT_KEY ?? 'MarouaneDmy_Orion-CRM';
const ES_URL = process.env.ES_URL ?? 'http://localhost:9200';
const ELK_PERIOD = process.env.ELK_PERIOD ?? '24h';
const MAX_RUNS = Number(process.env.MAX_RUNS ?? 30);
const WORKFLOW_FILE = 'ci.yml';

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

async function github(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
  });
  if (res.status === 403 || res.status === 429) {
    throw new Error(
      'Limite d\'appels de l\'API GitHub atteinte. Réessayez dans une heure, ou définissez GITHUB_TOKEN.',
    );
  }
  if (!res.ok) throw new Error(`GitHub ${path} a répondu ${res.status}`);
  return res.json();
}

const ms = (a, b) => new Date(b).getTime() - new Date(a).getTime();
const median = (values) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const average = (values) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);
const pct = (part, total) => (total ? `${((part / total) * 100).toFixed(1)} %` : 'n/a');

function duration(value) {
  if (value === null || value === undefined) return 'n/a';
  const s = Math.round(value / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${String(s % 60).padStart(2, '0')} s`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${String(m % 60).padStart(2, '0')} min`;
  return `${(value / DAY).toFixed(1)} jours`;
}

function stats(values) {
  return `médiane ${duration(median(values))}, moyenne ${duration(average(values))}, min ${duration(
    values.length ? Math.min(...values) : null,
  )}, max ${duration(values.length ? Math.max(...values) : null)} (n=${values.length})`;
}

// Seuils de performance DORA (Elite, High, Medium, Low)
function levelDeployFrequency(perDay) {
  if (perDay >= 1) return 'Elite';
  if (perDay >= 1 / 7) return 'High';
  if (perDay >= 1 / 30) return 'Medium';
  return 'Low';
}
function levelLeadTime(value) {
  if (value === null) return 'n/a';
  if (value < HOUR) return 'Elite';
  if (value < 7 * DAY) return 'High';
  if (value < 30 * DAY) return 'Medium';
  return 'Low';
}
function levelFailureRate(rate) {
  if (rate === null) return 'n/a';
  if (rate <= 0.15) return 'Elite';
  if (rate <= 0.3) return 'High';
  if (rate <= 0.45) return 'Medium';
  return 'Low';
}
function levelRestore(value) {
  if (value === null) return 'n/a';
  if (value < HOUR) return 'Elite';
  if (value < DAY) return 'High';
  if (value < 7 * DAY) return 'Medium';
  return 'Low';
}

const findJob = (jobs, prefix) => jobs.filter((job) => job.name.startsWith(prefix));
const jobDuration = (job) =>
  job.started_at && job.completed_at && job.conclusion !== 'skipped' ? ms(job.started_at, job.completed_at) : null;
const stepDuration = (job, stepName) => {
  const step = job.steps?.find((s) => s.name === stepName);
  return step?.started_at && step?.completed_at && step.conclusion === 'success'
    ? ms(step.started_at, step.completed_at)
    : null;
};

// ---------------------------------------------------------------------------
// 1. Collecte GitHub Actions
// ---------------------------------------------------------------------------

console.error(`Collecte des exécutions du workflow ${WORKFLOW_FILE} de ${REPO}...`);

const runs = [];
for (let page = 1; page <= 3; page++) {
  const data = await github(`/repos/${REPO}/actions/workflows/${WORKFLOW_FILE}/runs?per_page=100&page=${page}`);
  runs.push(...data.workflow_runs);
  if (data.workflow_runs.length < 100) break;
}
const completedRuns = runs.filter((run) => run.status === 'completed');

const detailed = completedRuns.slice(0, MAX_RUNS);
for (const run of detailed) {
  const data = await github(`/repos/${REPO}/actions/runs/${run.id}/jobs?per_page=50`);
  run.jobs = data.jobs;
}

const isBot = (run) => run.actor?.login?.includes('[bot]') || run.triggering_actor?.login?.includes('[bot]');
const isMainPush = (run) => run.event === 'push' && run.head_branch === 'main';

// Le déploiement continu n'existe qu'à partir de la première exécution sur main qui contient
// le job de déploiement. Les exécutions plus anciennes ne sont pas des déploiements.
const cdStart = detailed
  .filter((run) => isMainPush(run) && run.jobs && findJob(run.jobs, 'Déploiement').length)
  .map((run) => new Date(run.run_started_at).getTime())
  .sort((x, y) => x - y)[0];

// Changements arrivés sur main depuis la mise en place du CD
const deployments = detailed
  .filter((run) => isMainPush(run) && run.jobs && cdStart && new Date(run.run_started_at).getTime() >= cdStart)
  .map((run) => {
    const deploy = findJob(run.jobs, 'Déploiement')[0];
    return {
      run,
      deployJob: deploy,
      deployed: deploy?.conclusion === 'success',
      // Un changement arrivé sur main qui fait échouer le pipeline est un échec de changement
      failed: run.conclusion === 'failure',
      finishedAt: deploy?.completed_at ?? run.updated_at,
    };
  })
  .sort((a, b) => new Date(a.finishedAt) - new Date(b.finishedAt));

const successfulDeployments = deployments.filter((d) => d.deployed);

// ---------------------------------------------------------------------------
// 2. Pull requests pour le lead time
// ---------------------------------------------------------------------------

console.error('Collecte des pull requests fusionnées...');
const pulls = (await github(`/repos/${REPO}/pulls?state=closed&base=main&per_page=100`)).filter(
  (pr) => pr.merged_at && !pr.user.login.includes('[bot]'),
);
for (const pr of pulls) {
  const commits = await github(`/repos/${REPO}/pulls/${pr.number}/commits?per_page=100`);
  pr.firstCommitAt = commits
    .map((c) => c.commit.author.date)
    .sort((a, b) => new Date(a) - new Date(b))[0];
}

const leadTimes = [];
for (const d of successfulDeployments) {
  const pr = pulls.find((p) => p.merge_commit_sha === d.run.head_sha);
  const start = pr?.firstCommitAt ?? d.run.head_commit?.timestamp;
  if (start) {
    leadTimes.push({
      label: pr ? `PR #${pr.number}` : d.run.head_sha.slice(0, 7),
      firstCommit: start,
      merged: pr?.merged_at ?? null,
      deployed: d.finishedAt,
      leadTime: ms(start, d.finishedAt),
      mergeToDeploy: pr ? ms(pr.merged_at, d.finishedAt) : null,
    });
  }
}

// ---------------------------------------------------------------------------
// 3. Calcul DORA
// ---------------------------------------------------------------------------

const firstDeploy = successfulDeployments[0]?.finishedAt;
const periodDays = firstDeploy ? Math.max(ms(firstDeploy, new Date().toISOString()) / DAY, 1) : null;
const deployPerDay = periodDays ? successfulDeployments.length / periodDays : 0;

const failedChanges = deployments.filter((d) => d.failed);
const failureRate = deployments.length ? failedChanges.length / deployments.length : null;

// Temps de rétablissement, de l'échec au déploiement réussi suivant
const restoreTimes = failedChanges
  .map((failure) => {
    const next = successfulDeployments.find((d) => new Date(d.finishedAt) > new Date(failure.finishedAt));
    return next ? ms(failure.finishedAt, next.finishedAt) : null;
  })
  .filter((v) => v !== null);

const leadTimeMedian = median(leadTimes.map((l) => l.leadTime));
const restoreMedian = median(restoreTimes);

// ---------------------------------------------------------------------------
// 4. KPI du pipeline
// ---------------------------------------------------------------------------

const human = detailed.filter((run) => !isBot(run));
const bots = detailed.filter(isBot);
const successful = human.filter((run) => run.conclusion === 'success');

const prRuns = successful.filter((run) => run.event === 'pull_request');
const mainRuns = successful.filter(isMainPush);
const runDuration = (run) => ms(run.run_started_at, run.updated_at);

const jobKpi = (prefix) =>
  human.flatMap((run) => findJob(run.jobs ?? [], prefix)).filter((j) => j.conclusion === 'success').map(jobDuration).filter((v) => v !== null);
const testKpi = (prefix) =>
  human.flatMap((run) => findJob(run.jobs ?? [], prefix)).map((j) => stepDuration(j, 'Tests et couverture')).filter((v) => v !== null);

// ---------------------------------------------------------------------------
// 5. SonarQube Cloud
// ---------------------------------------------------------------------------

let sonar = null;
try {
  const metrics = [
    'alert_status', 'ncloc', 'coverage', 'duplicated_lines_density', 'bugs', 'vulnerabilities',
    'code_smells', 'security_hotspots', 'reliability_rating', 'security_rating', 'sqale_rating',
  ].join(',');
  const res = await fetch(`https://sonarcloud.io/api/measures/component?component=${SONAR_KEY}&metricKeys=${metrics}`);
  if (res.ok) {
    const data = await res.json();
    sonar = Object.fromEntries(data.component.measures.map((m) => [m.metric, m.value]));
  }
} catch {
  sonar = null;
}
const rating = (value) => (value ? 'ABCDE'[Math.round(Number(value)) - 1] ?? value : 'n/a');

// ---------------------------------------------------------------------------
// 6. Application (ELK)
// ---------------------------------------------------------------------------

let elk = null;
try {
  const query = {
    size: 0,
    query: {
      bool: {
        filter: [{ term: { 'event.keyword': 'http_request' } }, { range: { '@timestamp': { gte: `now-${ELK_PERIOD}` } } }],
      },
    },
    aggs: {
      services: {
        terms: { field: 'service.keyword' },
        aggs: {
          errors4xx: { filter: { range: { http_status: { gte: 400, lt: 500 } } } },
          errors5xx: { filter: { range: { http_status: { gte: 500 } } } },
          p95: { percentiles: { field: 'response_time_ms', percents: [95] } },
          avg: { avg: { field: 'response_time_ms' } },
          perMinute: { date_histogram: { field: '@timestamp', fixed_interval: '1m' } },
        },
      },
    },
  };
  const res = await fetch(`${ES_URL}/orion-crm-logs-*/_search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
  });
  if (res.ok) {
    const data = await res.json();
    elk = data.aggregations.services.buckets.map((b) => ({
      service: b.key,
      requests: b.doc_count,
      errors4xx: b.errors4xx.doc_count,
      errors5xx: b.errors5xx.doc_count,
      p95: b.p95.values['95.0'],
      avg: b.avg.value,
      peakPerMinute: Math.max(0, ...b.perMinute.buckets.map((m) => m.doc_count)),
    }));
  }
} catch {
  elk = null;
}

// ---------------------------------------------------------------------------
// 7. Rapport
// ---------------------------------------------------------------------------

const out = [];
const line = (text = '') => out.push(text);
const fmtDate = (d) => (d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'n/a');

line(`# Rapport DORA et KPI, ${REPO}`);
line();
line(`Généré le ${fmtDate(new Date())}. ${completedRuns.length} exécutions terminées, ${detailed.length} analysées en détail.`);
line();
line('## Métriques DORA (pipeline CI/CD)');
line();
line('| Métrique | Valeur | Niveau DORA |');
line('|---|---|---|');
line(
  `| Fréquence de déploiement | ${successfulDeployments.length} déploiement(s) réussi(s) en ${periodDays ? periodDays.toFixed(1) : 'n/a'} jour(s), soit ${(deployPerDay * 7).toFixed(1)} par semaine | ${levelDeployFrequency(deployPerDay)} |`,
);
line(`| Délai de mise en production (médiane) | ${duration(leadTimeMedian)} | ${levelLeadTime(leadTimeMedian)} |`);
line(
  `| Taux d'échec des changements | ${failedChanges.length} sur ${deployments.length} changement(s) arrivé(s) sur main (${failureRate === null ? 'n/a' : pct(failedChanges.length, deployments.length)}) | ${levelFailureRate(failureRate)} |`,
);
line(
  `| Temps de rétablissement (médiane) | ${restoreTimes.length ? duration(restoreMedian) : 'aucun échec à rétablir sur la période'} | ${levelRestore(restoreMedian)} |`,
);
line();
line('### Détail du délai de mise en production');
line();
line('| Changement | Premier commit | Fusion | Déployé | Lead time | Fusion vers déploiement |');
line('|---|---|---|---|---|---|');
for (const l of leadTimes) {
  line(`| ${l.label} | ${fmtDate(l.firstCommit)} | ${fmtDate(l.merged)} | ${fmtDate(l.deployed)} | ${duration(l.leadTime)} | ${duration(l.mergeToDeploy)} |`);
}
line();
line('### Détail des changements sur main');
line();
line('| Exécution | Date | Résultat | Déploiement |');
line('|---|---|---|---|');
for (const d of deployments) {
  line(`| #${d.run.run_number} ${d.run.display_title.slice(0, 50)} | ${fmtDate(d.finishedAt)} | ${d.run.conclusion} | ${d.deployJob?.conclusion ?? 'non lancé'} |`);
}
line();
line('## KPI du pipeline');
line();
line('| KPI | Valeur |');
line('|---|---|');
line(`| Taux de succès du pipeline (hors bots) | ${pct(successful.length, human.length)} (${successful.length} sur ${human.length}) |`);
line(`| Taux de succès des pull requests Dependabot | ${pct(bots.filter((r) => r.conclusion === 'success').length, bots.length)} (${bots.length} exécutions) |`);
line(`| Durée totale, pull request | ${stats(prRuns.map(runDuration))} |`);
line(`| Durée totale, main avec déploiement | ${stats(mainRuns.filter((r) => findJob(r.jobs ?? [], 'Déploiement').length).map(runDuration))} |`);
line(`| Job Back-end | ${stats(jobKpi('Back-end'))} |`);
line(`| Job Front-end | ${stats(jobKpi('Front-end'))} |`);
line(`| Job Conteneurs | ${stats(jobKpi('Conteneurs'))} |`);
line(`| Job SonarQube | ${stats(jobKpi('Analyse SonarQube'))} |`);
line(`| Job Publication (par image) | ${stats(jobKpi('Publication'))} |`);
line(`| Job Déploiement | ${stats(jobKpi('Déploiement'))} |`);
line(`| Étape de tests, back-end | ${stats(testKpi('Back-end'))} |`);
line(`| Étape de tests, front-end | ${stats(testKpi('Front-end'))} |`);
line();
line('## Qualité (SonarQube Cloud, branche main)');
line();
if (sonar) {
  line('| Mesure | Valeur |');
  line('|---|---|');
  line(`| Quality Gate | ${sonar.alert_status ?? 'n/a'} |`);
  line(`| Lignes de code | ${sonar.ncloc ?? 'n/a'} |`);
  line(`| Couverture | ${sonar.coverage ?? 'n/a'} % |`);
  line(`| Duplication | ${sonar.duplicated_lines_density ?? 'n/a'} % |`);
  line(`| Bugs, vulnérabilités, code smells | ${sonar.bugs ?? 'n/a'}, ${sonar.vulnerabilities ?? 'n/a'}, ${sonar.code_smells ?? 'n/a'} |`);
  line(`| Security Hotspots | ${sonar.security_hotspots ?? 'n/a'} |`);
  line(`| Notes fiabilité, sécurité, maintenabilité | ${rating(sonar.reliability_rating)}, ${rating(sonar.security_rating)}, ${rating(sonar.sqale_rating)} |`);
} else {
  line(`Mesures indisponibles (vérifier SONAR_PROJECT_KEY, actuellement ${SONAR_KEY}).`);
}
line();
line(`## Application (ELK, ${ELK_PERIOD})`);
line();
if (elk?.length) {
  line('| Service | Requêtes | Erreurs 4xx | Erreurs 5xx | Taux d\'erreur | Temps moyen | 95e centile | Pic par minute |');
  line('|---|---|---|---|---|---|---|---|');
  for (const s of elk) {
    line(
      `| ${s.service} | ${s.requests} | ${s.errors4xx} | ${s.errors5xx} | ${pct(s.errors4xx + s.errors5xx, s.requests)} | ${s.avg?.toFixed(1) ?? 'n/a'} ms | ${s.p95?.toFixed(1) ?? 'n/a'} ms | ${s.peakPerMinute} |`,
    );
  }
} else {
  line(`Elasticsearch indisponible sur ${ES_URL} ou aucun log sur la période (lancer la stack ELK et le script de trafic).`);
}

console.log(out.join('\n'));
writeFileSync(
  'dora-report.json',
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      repo: REPO,
      dora: {
        deploymentsSucceeded: successfulDeployments.length,
        periodDays,
        deploymentsPerWeek: deployPerDay * 7,
        leadTimeMedianMs: leadTimeMedian,
        changeFailureRate: failureRate,
        restoreMedianMs: restoreMedian,
      },
      leadTimes,
      sonar,
      elk,
    },
    null,
    2,
  ),
);
console.error('\nRapport enregistré dans dora-report.json');
