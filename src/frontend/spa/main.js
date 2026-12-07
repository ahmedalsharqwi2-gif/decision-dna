import { invoke, view, router } from '@forge/bridge';

/**
 * DecisionDNA pages SPA (Custom UI): serves the Jira global page, Jira
 * project page and Confluence global page from one static bundle. The view
 * and default project come from the Forge context.
 *
 * Sections of the directive this implements:
 * - 4 (interactive evidence graph: selection, inspection, zoom, pan,
 *   filtering, keyboard alternatives, source navigation, stored data only)
 * - 5 (impact analysis view), 6 (timeline view), 7 (risk factor breakdown)
 * - 8 (global page: registry, health, risk distribution, open signals,
 *   review queue, impact, search/filters; project page scoped to a project)
 * - 15 (empty/loading/error/permission states, responsive, native feel)
 */

const state = {
  projectKey: null,
  isProjectPage: false,
  baseUrl: null,
  currentView: 'overview',
  overview: null,
  selectedDecision: null,
  graph: null,
  graphFilters: { decision: true, 'jira-issue': true, 'confluence-page': true, assumption: true, dependency: true, signal: true, review: true },
  graphMode: 'canvas', // or 'list' (accessible alternative)
};

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), v);
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
};

const content = () => document.getElementById('content');
const statusEl = () => document.getElementById('status');

function setStatus(message, isError = false) {
  const s = statusEl();
  s.textContent = message || '';
  s.className = isError ? 'status error' : 'status';
}

function healthOf(driftState) {
  return driftState === 'violated' ? 'confirmed' : driftState === 'flagged' ? 'potential' : 'healthy';
}

function badge(text, kind) {
  return el('span', { class: `badge ${kind}`, text });
}

function sourceLink(ref) {
  if (!ref || !state.baseUrl) return null;
  if (ref.type === 'jira-issue') return `${state.baseUrl}/browse/${ref.id}`;
  if (ref.type === 'confluence-page') return `${state.baseUrl}/wiki/pages/viewinfo.action?pageId=${encodeURIComponent(ref.id)}`;
  return null;
}

async function openSource(ref) {
  const url = sourceLink(ref);
  if (url) await router.open(url);
}

/* ---------------- Overview ---------------- */

function diagnosticsLine(data) {
  if (!data || !data.diagnostics) return null;
  const d = data.diagnostics;
  const checks = d.projectsChecked
    ? `${d.projectsChecked} project access check(s): ${d.accessibleProjects} allowed, ${d.deniedProjects} denied, ${d.erroredProjects} errored`
    : 'no project access checks run';
  return el('p', { class: 'diagnostics', text: `Diagnostics: ${d.returnedDecisions} decision(s) shown; ${checks}` });
}

function renderOverview() {
  const data = state.overview;
  const c = content();
  c.innerHTML = '';
  c.setAttribute('aria-busy', 'false');
  if (data && data.accessError) {
    c.append(el('div', { class: 'empty-state' },
      el('h2', { text: 'Could not verify project access' }),
      el('p', { text: 'DecisionDNA could not confirm which projects you can browse (the access check itself failed, usually a cross-product API issue on this module). No data is shown rather than risking disclosure. Refresh to retry; if it persists, check the app logs for access-check lines.' }),
      el('button', { class: 'btn', type: 'button', onclick: () => loadOverview() }, 'Retry'),
      ...(diagnosticsLine(data) ? [diagnosticsLine(data)] : [])));
    return;
  }
  if (!data || data.decisionCount === 0) {
    c.append(el('div', { class: 'empty-state' },
      el('h2', { text: 'No decisions recorded yet' }),
      el('p', { text: 'Register a decision from the Jira issue panel or the Confluence macro to start tracking drift.' }),
      ...(diagnosticsLine(data) ? [diagnosticsLine(data)] : [])));
    return;
  }
  const cards = el('div', { class: 'cards' },
    el('div', { class: 'card healthy' }, el('span', { class: 'num', text: data.byDriftState.clear }), el('span', { class: 'lbl', text: 'Clear' })),
    el('div', { class: 'card potential' }, el('span', { class: 'num', text: data.byDriftState.flagged }), el('span', { class: 'lbl', text: 'Flagged (potential)' })),
    el('div', { class: 'card confirmed' }, el('span', { class: 'num', text: data.byDriftState.violated }), el('span', { class: 'lbl', text: 'Violated (confirmed)' })),
    el('div', { class: 'card' }, el('span', { class: 'num', text: data.openSignals }), el('span', { class: 'lbl', text: 'Open signals' })),
    el('div', { class: 'card' }, el('span', { class: 'num', text: data.reviewQueue.length }), el('span', { class: 'lbl', text: 'Awaiting manager' })),
  );
  const bandCard = el('div', { class: 'card' },
    el('span', { class: 'lbl', text: 'Risk distribution' }),
    el('div', { text: `low ${data.byRiskBand.low} · moderate ${data.byRiskBand.moderate} · high ${data.byRiskBand.high} · critical ${data.byRiskBand.critical}` }));
  cards.append(bandCard);
  c.append(cards);

  const top = [...data.decisions].sort((a, b) => b.riskScore - a.riskScore).slice(0, 10);
  c.append(el('h2', { text: 'Highest-risk decisions' }));
  c.append(decisionTable(top));
}

function decisionTable(decisions) {
  const table = el('table', { role: 'grid' });
  table.append(el('thead', {}, el('tr', {},
    el('th', { text: 'Decision' }), el('th', { text: 'Project' }), el('th', { text: 'Status' }),
    el('th', { text: 'Drift' }), el('th', { text: 'Risk' }), el('th', { text: 'Open signals' }))));
  const tbody = el('tbody');
  for (const d of decisions) {
    const row = el('tr', { 'data-decision': d.decisionId, tabindex: '0', role: 'row' },
      el('td', { text: d.title }),
      el('td', { text: d.projectKey }),
      el('td', { text: d.status }),
      el('td', {}, badge(d.driftState, healthOf(d.driftState))),
      el('td', { text: `${d.riskScore} (${d.riskBand})` }),
      el('td', { text: `${d.openSignals}/${d.totalSignals}` }));
    const open = () => openDecisionDetail(d.projectKey, d.decisionId);
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    tbody.append(row);
  }
  table.append(tbody);
  return table;
}

/* ---------------- Registry (search + filters) ---------------- */

async function renderRegistry() {
  const c = content();
  c.innerHTML = '';
  const q = el('input', { type: 'search', placeholder: 'Search title or description', 'aria-label': 'Search decisions' });
  const driftSel = el('select', { 'aria-label': 'Filter by drift state' },
    el('option', { value: '', text: 'All drift states' }),
    el('option', { value: 'clear', text: 'Clear' }),
    el('option', { value: 'flagged', text: 'Flagged' }),
    el('option', { value: 'violated', text: 'Violated' }));
  const projSel = el('select', { 'aria-label': 'Filter by project' }, el('option', { value: '', text: 'All projects' }));
  for (const p of state.overview?.projects ?? []) projSel.append(el('option', { value: p, text: p }));
  if (state.projectKey) projSel.value = state.projectKey;
  const results = el('div');
  const runSearch = async () => {
    results.innerHTML = '';
    setStatus('Searching...');
    try {
      const r = await invoke('searchDecisions', { query: q.value || undefined, driftState: driftSel.value || undefined, projectKey: projSel.value || undefined });
      setStatus('');
      results.innerHTML = '';
      if (r.results.length === 0) {
        results.append(el('div', { class: 'empty-state', text: 'No decisions match these filters.' }));
      } else {
        results.append(decisionTable(r.results));
      }
    } catch (e) {
      setStatus(`Search failed: ${e.message}`, true);
    }
  };
  q.addEventListener('input', debounce(runSearch, 300));
  driftSel.addEventListener('change', runSearch);
  projSel.addEventListener('change', runSearch);
  c.append(el('div', { class: 'filters' },
    el('label', {}, 'Search', q), el('label', {}, 'Drift state', driftSel), el('label', {}, 'Project', projSel)));
  c.append(results);
  await runSearch();
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/* ---------------- Review queue ---------------- */

function renderReviewQueue() {
  const c = content();
  c.innerHTML = '';
  const queue = state.overview?.reviewQueue ?? [];
  if (queue.length === 0) {
    c.append(el('div', { class: 'empty-state' },
      el('h2', { text: 'No reviews waiting' }),
      el('p', { text: 'When a drift signal needs a manager decision it appears here.' })));
    return;
  }
  const table = el('table');
  table.append(el('thead', {}, el('tr', {},
    el('th', { text: 'Decision' }), el('th', { text: 'Rule' }), el('th', { text: 'Severity' }),
    el('th', { text: 'Kind' }), el('th', { text: 'Requested' }), el('th', { text: 'Routing' }))));
  const tbody = el('tbody');
  for (const r of queue) {
    const row = el('tr', { 'data-decision': r.decisionId, tabindex: '0' },
      el('td', { text: r.decisionTitle }),
      el('td', { text: r.ruleId }),
      el('td', {}, badge(r.severity, r.severity === 'critical' || r.severity === 'high' ? 'confirmed' : 'neutral')),
      el('td', { text: r.kind }),
      el('td', { text: new Date(r.requestedAt).toLocaleString() }),
      el('td', { text: r.routedTo ?? 'unrouted' }));
    const open = () => openDecisionDetail(r.projectKey, r.decisionId);
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    tbody.append(row);
  }
  table.append(tbody);
  c.append(table);
}

/* ---------------- Decision detail ---------------- */

async function openDecisionDetail(projectKey, decisionId) {
  setStatus('Loading decision...');
  try {
    const [detail, timeline] = await Promise.all([
      invoke('getDecisionDetail', { projectKey, decisionId }),
      invoke('getTimeline', { projectKey, decisionId }),
    ]);
    setStatus('');
    state.selectedDecision = { projectKey, decisionId, detail, timeline };
    renderDecisionDetail();
  } catch (e) {
    setStatus(`Could not load the decision: ${e.message}`, true);
  }
}

function renderDecisionDetail() {
  const { projectKey, decisionId, detail, timeline } = state.selectedDecision;
  const d = detail.decision;
  const c = content();
  c.innerHTML = '';

  c.append(el('button', { class: 'btn', type: 'button', onclick: () => renderCurrentView() }, '← Back'));
  c.append(el('h2', { text: d.title }));
  c.append(el('p', {},
    badge(d.driftState, healthOf(d.driftState)), ' ',
    el('span', { text: `status ${d.status} · project ${projectKey} · owner ${d.ownerId}` })));
  c.append(el('p', { text: d.description }));

  // Risk breakdown (section 7): factors, weights, contributions, band.
  const riskPanel = el('div', { class: 'detail-panel' },
    el('h3', { text: `Risk: ${d.riskScore}/100 (${detail.riskBand})` }),
    el('p', { text: 'A weighted exposure score, not a probability. The band summarizes the aggregate score; a single signal can have critical severity while the band is lower.' }));
  if (detail.riskFactors.length > 0) {
    const table = el('table', { class: 'factor-table' });
    table.append(el('thead', {}, el('tr', {},
      el('th', { text: 'Factor' }), el('th', { text: 'Weight' }), el('th', { text: 'Value' }),
      el('th', { text: 'Contribution' }), el('th', { text: 'Why' }))));
    const tbody = el('tbody');
    for (const f of detail.riskFactors) {
      tbody.append(el('tr', {},
        el('td', { text: f.name }),
        el('td', { text: f.weight.toFixed(2) }),
        el('td', { text: f.value.toFixed(2) }),
        el('td', { text: (100 * f.contribution).toFixed(1) }),
        el('td', { text: f.explanation })));
    }
    table.append(tbody);
    riskPanel.append(table);
  } else {
    riskPanel.append(el('p', { text: 'No signals yet; the factor breakdown appears after the first drift evaluation.' }));
  }
  c.append(riskPanel);

  // Actions: graph, impact, and the authorized update form.
  const actions = el('div', { class: 'filters' },
    el('button', { class: 'btn', type: 'button', onclick: () => showGraphFor(projectKey, decisionId) }, 'Evidence graph'),
    el('button', { class: 'btn', type: 'button', onclick: () => showImpact(projectKey, decisionId) }, 'Impact analysis'));
  c.append(actions);

  c.append(updateForm(projectKey, decisionId, d));

  // Timeline (section 6).
  const tl = el('ul', { class: 'timeline' });
  for (const e of timeline) {
    const item = el('li', { class: e.type },
      el('span', { class: 'when', text: new Date(e.at).toLocaleString() }),
      el('strong', { text: e.type }), document.createTextNode(' — ' + e.summary),
      el('span', { class: 'badge neutral', text: e.actorId === 'app' ? 'app' : 'user' }));
    if (e.sourceRef) {
      const url = sourceLink(e.sourceRef);
      if (url) item.append(' ', el('a', { href: url, target: '_blank', rel: 'noreferrer', text: e.sourceRef.id }));
    }
    tl.append(item);
  }
  c.append(el('div', { class: 'detail-panel' }, el('h3', { text: 'Timeline' }), tl));
  document.getElementById('main').focus();
}

function updateForm(projectKey, decisionId, d) {
  const panel = el('div', { class: 'detail-panel' }, el('h3', { text: 'Update decision' }));
  const statusSel = el('select', { 'aria-label': 'New status' }, el('option', { value: '', text: `keep ${d.status}` }));
  for (const s of ['proposed', 'approved', 'rejected', 'superseded']) {
    if (s !== d.status) statusSel.append(el('option', { value: s, text: s }));
  }
  const deadline = el('input', { type: 'date', 'aria-label': 'Review deadline', value: (d.reviewDeadline || '').slice(0, 10) });
  const msg = el('p', { class: 'status' });
  const submit = el('button', {
    class: 'btn primary', type: 'button', onclick: async () => {
      const patch = {};
      if (statusSel.value) patch.status = statusSel.value;
      if (deadline.value && deadline.value !== (d.reviewDeadline || '').slice(0, 10)) patch.reviewDeadline = `${deadline.value}T00:00:00.000Z`;
      if (Object.keys(patch).length === 0) { msg.textContent = 'Nothing to update.'; return; }
      submit.disabled = true;
      msg.textContent = 'Updating...';
      try {
        await invoke('updateDecision', { projectKey, decisionId, patch });
        msg.textContent = 'Updated and audited.';
        await openDecisionDetail(projectKey, decisionId);
      } catch (e) {
        // Permission-denied and invalid-transition states surface here.
        msg.textContent = e.message;
      } finally {
        submit.disabled = false;
      }
    },
  }, 'Apply update');
  panel.append(el('div', { class: 'filters' },
    el('label', {}, 'Status', statusSel),
    el('label', {}, 'Review deadline', deadline),
    submit));
  panel.append(msg);
  panel.append(el('p', { class: 'status', text: 'Updates are limited to the decision owner, approvers and authorized reviewers; every change is audited before it applies.' }));
  return panel;
}

/* ---------------- Impact analysis ---------------- */

async function showImpact(projectKey, decisionId) {
  setStatus('Analyzing impact...');
  try {
    const impact = await invoke('getImpact', { projectKey, decisionId });
    setStatus('');
    const c = content();
    const panel = el('div', { class: 'detail-panel' }, el('h3', { text: `Downstream impact of "${impact.sourceTitle}"` }));
    const renderList = (items, label) => {
      if (items.length === 0) return el('p', { text: `No ${label} decisions.` });
      const ul = el('ul');
      for (const d of items) {
        ul.append(el('li', {},
          el('strong', { text: d.title }),
          ` [${d.projectKey}] risk ${d.riskScore}, ${d.openSignalCount} open signal(s), via ${d.viaImportance} dependency`,
          el('br'),
          el('span', { class: 'status', text: `path: ${d.path.map((p) => p.slice(0, 8)).join(' → ')}` })));
      }
      return el('div', {}, el('h4', { text: `${label} (${items.length})` }), ul);
    };
    panel.append(renderList(impact.direct, 'Directly affected'));
    panel.append(renderList(impact.indirect, 'Indirectly affected'));
    panel.append(el('p', { text: `Affected projects: ${impact.affectedProjects.join(', ') || 'none'}` }));
    panel.append(el('p', { class: 'status', text: 'Impact is computed from recorded dependency and evidence data only; no business impact is inferred.' }));
    c.append(panel);
    panel.scrollIntoView({ behavior: 'smooth' });
  } catch (e) {
    setStatus(`Impact analysis failed: ${e.message}`, true);
  }
}

/* ---------------- Evidence graph (section 4) ---------------- */

async function showGraphFor(projectKey, decisionId) {
  setStatus('Loading evidence graph...');
  try {
    state.graph = await invoke('getDecisionGraph', { projectKey, decisionId });
    state.graphScope = { projectKey, decisionId };
    setStatus('');
    switchView('graph');
  } catch (e) {
    setStatus(`Could not load the graph: ${e.message}`, true);
  }
}

async function renderGraphView() {
  const c = content();
  c.innerHTML = '';
  const scopePicker = el('div', { class: 'filters' });
  const sel = el('select', { 'aria-label': 'Graph scope' });
  sel.append(el('option', { value: '', text: 'Choose a decision...' }));
  for (const d of state.overview?.decisions ?? []) {
    sel.append(el('option', { value: `${d.projectKey}|${d.decisionId}`, text: `${d.title} (${d.projectKey})` }));
  }
  sel.addEventListener('change', () => {
    if (!sel.value) return;
    const [projectKey, decisionId] = sel.value.split('|');
    showGraphFor(projectKey, decisionId);
  });
  scopePicker.append(el('label', {}, 'Decision', sel));
  c.append(scopePicker);

  if (!state.graph) {
    c.append(el('div', { class: 'empty-state', text: 'Pick a decision to see its evidence graph.' }));
    return;
  }

  const toolbar = el('div', { class: 'graph-toolbar' },
    el('button', { class: 'btn', type: 'button', onclick: () => zoomGraph(1.25), 'aria-label': 'Zoom in' }, '+'),
    el('button', { class: 'btn', type: 'button', onclick: () => zoomGraph(0.8), 'aria-label': 'Zoom out' }, '−'),
    el('button', { class: 'btn', type: 'button', onclick: () => panGraph(-60, 0), 'aria-label': 'Pan left' }, '←'),
    el('button', { class: 'btn', type: 'button', onclick: () => panGraph(60, 0), 'aria-label': 'Pan right' }, '→'),
    el('button', { class: 'btn', type: 'button', onclick: () => panGraph(0, -60), 'aria-label': 'Pan up' }, '↑'),
    el('button', { class: 'btn', type: 'button', onclick: () => panGraph(0, 60), 'aria-label': 'Pan down' }, '↓'));
  const filterSet = el('fieldset', {}, el('legend', { text: 'Filter nodes' }));
  for (const kind of Object.keys(state.graphFilters)) {
    const box = el('input', { type: 'checkbox', id: `f-${kind}` });
    box.checked = state.graphFilters[kind];
    box.addEventListener('change', () => { state.graphFilters[kind] = box.checked; drawGraph(); });
    filterSet.append(el('label', { for: `f-${kind}` }, box, ` ${kind}`));
  }
  const modeBtn = el('button', {
    class: 'btn', type: 'button',
    onclick: () => { state.graphMode = state.graphMode === 'canvas' ? 'list' : 'canvas'; drawGraph(); },
  }, state.graphMode === 'canvas' ? 'Switch to list view (accessible)' : 'Switch to graph view');
  toolbar.append(filterSet, modeBtn);

  const wrap = el('div', { class: 'graph-wrap' }, toolbar, el('div', { id: 'graph-host' }));
  c.append(wrap);
  c.append(el('div', { id: 'node-info', class: 'side-panel', 'aria-live': 'polite' }));
  drawGraph();
}

const graphView = { scale: 1, x: 0, y: 0 };
function zoomGraph(factor) { graphView.scale = Math.min(4, Math.max(0.2, graphView.scale * factor)); drawGraph(); }
function panGraph(dx, dy) { graphView.x += dx; graphView.y += dy; drawGraph(); }

function layoutGraph(nodes, edges, width, height) {
  // Simple deterministic force layout, fixed iteration count.
  const pos = new Map(nodes.map((n, i) => [n.id, {
    x: width / 2 + 160 * Math.cos((2 * Math.PI * i) / Math.max(1, nodes.length)),
    y: height / 2 + 140 * Math.sin((2 * Math.PI * i) / Math.max(1, nodes.length)),
  }]));
  for (let iter = 0; iter < 120; iter++) {
    const disp = new Map(nodes.map((n) => [n.id, { x: 0, y: 0 }]));
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = pos.get(nodes[i].id); const b = pos.get(nodes[j].id);
        let dx = a.x - b.x; let dy = a.y - b.y;
        let dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const force = 9000 / (dist * dist);
        dx /= dist; dy /= dist;
        disp.get(nodes[i].id).x += dx * force; disp.get(nodes[i].id).y += dy * force;
        disp.get(nodes[j].id).x -= dx * force; disp.get(nodes[j].id).y -= dy * force;
      }
    }
    for (const e of edges) {
      const a = pos.get(e.from); const b = pos.get(e.to);
      if (!a || !b) continue;
      const dx = b.x - a.x; const dy = b.y - a.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const force = (dist - 140) * 0.02;
      disp.get(e.from).x += (dx / dist) * force; disp.get(e.from).y += (dy / dist) * force;
      disp.get(e.to).x -= (dx / dist) * force; disp.get(e.to).y -= (dy / dist) * force;
    }
    for (const n of nodes) {
      const p = pos.get(n.id); const d = disp.get(n.id);
      p.x = Math.min(width - 40, Math.max(40, p.x + Math.max(-12, Math.min(12, d.x))));
      p.y = Math.min(height - 30, Math.max(30, p.y + Math.max(-12, Math.min(12, d.y))));
    }
  }
  return pos;
}

function drawGraph() {
  const host = document.getElementById('graph-host');
  if (!host || !state.graph) return;
  host.innerHTML = '';
  const { nodes, edges } = state.graph;
  const visible = nodes.filter((n) => state.graphFilters[n.kind] !== false);
  const visibleIds = new Set(visible.map((n) => n.id));
  const visibleEdges = edges.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to));

  if (state.graphMode === 'list') {
    // Accessible alternative: the same data as navigable lists.
    const listWrap = el('div', { class: 'graph-list' });
    listWrap.append(el('h4', { text: `Nodes (${visible.length})` }));
    const ul = el('ul');
    for (const n of visible) {
      const item = el('li', {}, badge(n.health, n.health), ` [${n.kind}] ${n.label}`, n.detail ? ` — ${n.detail}` : '');
      const url = n.sourceRef ? sourceLink(n.sourceRef) : null;
      if (url) item.append(' ', el('a', { href: url, target: '_blank', rel: 'noreferrer', text: 'open source' }));
      ul.append(item);
    }
    listWrap.append(ul);
    listWrap.append(el('h4', { text: `Relationships (${visibleEdges.length})` }));
    const el2 = el('ul');
    for (const e of visibleEdges) {
      el2.append(el('li', { text: `${labelFor(nodes, e.from)} —${e.kind}${e.label ? ` (${e.label})` : ''}→ ${labelFor(nodes, e.to)}` }));
    }
    listWrap.append(el2);
    host.append(listWrap);
    return;
  }

  const W = 900; const H = 520;
  const pos = layoutGraph(visible, visibleEdges, W, H);
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'graph');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', 'Evidence graph');
  svg.setAttribute('tabindex', '0');
  svg.addEventListener('keydown', (e) => {
    if (e.key === '+' || e.key === '=') zoomGraph(1.25);
    else if (e.key === '-') zoomGraph(0.8);
    else if (e.key === 'ArrowLeft') panGraph(-60, 0);
    else if (e.key === 'ArrowRight') panGraph(60, 0);
    else if (e.key === 'ArrowUp') panGraph(0, -60);
    else if (e.key === 'ArrowDown') panGraph(0, 60);
    else return;
    e.preventDefault();
  });
  const world = document.createElementNS(svgNS, 'g');
  world.setAttribute('transform', `translate(${graphView.x} ${graphView.y}) scale(${graphView.scale})`);
  svg.append(world);

  // Pointer pan + wheel zoom.
  let drag = null;
  svg.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    graphView.x += (e.clientX - drag.x) / graphView.scale;
    graphView.y += (e.clientY - drag.y) / graphView.scale;
    drag = { x: e.clientX, y: e.clientY };
    world.setAttribute('transform', `translate(${graphView.x} ${graphView.y}) scale(${graphView.scale})`);
  });
  svg.addEventListener('pointerup', () => { drag = null; });
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomGraph(e.deltaY < 0 ? 1.1 : 0.9); }, { passive: false });

  for (const e of visibleEdges) {
    const a = pos.get(e.from); const b = pos.get(e.to);
    const line = document.createElementNS(svgNS, 'line');
    line.setAttribute('x1', a.x); line.setAttribute('y1', a.y);
    line.setAttribute('x2', b.x); line.setAttribute('y2', b.y);
    line.setAttribute('class', `edge ${e.kind}`);
    world.append(line);
    if (e.label) {
      const t = document.createElementNS(svgNS, 'text');
      t.setAttribute('x', (a.x + b.x) / 2); t.setAttribute('y', (a.y + b.y) / 2 - 3);
      t.setAttribute('class', 'edge-label');
      t.textContent = e.label;
      world.append(t);
    }
  }
  for (const n of visible) {
    const p = pos.get(n.id);
    const g = document.createElementNS(svgNS, 'g');
    g.setAttribute('class', `node ${n.kind} ${n.health}`);
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `${n.kind} ${n.label}, health ${n.health}`);
    const circle = document.createElementNS(svgNS, 'circle');
    circle.setAttribute('cx', p.x); circle.setAttribute('cy', p.y);
    circle.setAttribute('r', n.kind === 'decision' ? 16 : 10);
    const label = document.createElementNS(svgNS, 'text');
    label.setAttribute('x', p.x + 18); label.setAttribute('y', p.y + 4);
    label.textContent = n.label.length > 42 ? `${n.label.slice(0, 40)}…` : n.label;
    g.append(circle, label);
    const select = () => showNodeInfo(n, visibleEdges);
    g.addEventListener('click', select);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); } });
    world.append(g);
  }
  host.append(svg);
}

function labelFor(nodes, id) {
  const n = nodes.find((x) => x.id === id);
  return n ? n.label : id;
}

async function showNodeInfo(node, edges) {
  const panel = document.getElementById('node-info');
  panel.innerHTML = '';
  panel.append(el('h3', { text: node.label }));
  panel.append(el('p', {}, badge(node.health, node.health), ` ${node.kind}`, node.detail ? ` — ${node.detail}` : ''));
  const related = edges.filter((e) => e.from === node.id || e.to === node.id);
  if (related.length > 0) {
    const ul = el('ul');
    for (const e of related) {
      ul.append(el('li', { text: `${e.kind}: ${labelFor(state.graph.nodes, e.from)} → ${labelFor(state.graph.nodes, e.to)}${e.label ? ` (${e.label})` : ''}` }));
    }
    panel.append(el('h4', { text: 'Relationships' }), ul);
  }
  const url = node.sourceRef ? sourceLink(node.sourceRef) : null;
  if (url) {
    panel.append(el('button', { class: 'btn primary', type: 'button', onclick: () => openSource(node.sourceRef) }, 'Open source record'));
  }
  panel.scrollIntoView({ behavior: 'smooth' });
}

/* ---------------- App shell ---------------- */

function renderCurrentView() {
  if (state.currentView === 'overview') renderOverview();
  else if (state.currentView === 'registry') renderRegistry();
  else if (state.currentView === 'review') renderReviewQueue();
  else if (state.currentView === 'graph') renderGraphView();
}

function switchView(name) {
  state.currentView = name;
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === name)));
  renderCurrentView();
}

async function loadOverview() {
  setStatus('Loading DecisionDNA...');
  content().setAttribute('aria-busy', 'true');
  try {
    if (state.isProjectPage && state.projectKey) {
      const project = await invoke('getProjectOverview', { projectKey: state.projectKey });
      // Project page: shape the overview from project data.
      state.overview = {
        decisionCount: project.decisions.length,
        byDriftState: {
          clear: project.decisions.filter((d) => d.driftState === 'clear').length,
          flagged: project.decisions.filter((d) => d.driftState === 'flagged').length,
          violated: project.decisions.filter((d) => d.driftState === 'violated').length,
        },
        byRiskBand: {
          low: project.decisions.filter((d) => d.riskScore < 25).length,
          moderate: project.decisions.filter((d) => d.riskScore >= 25 && d.riskScore < 50).length,
          high: project.decisions.filter((d) => d.riskScore >= 50 && d.riskScore < 75).length,
          critical: project.decisions.filter((d) => d.riskScore >= 75).length,
        },
        openSignals: project.decisions.reduce((a, d) => a + (d.openSignals ?? 0), 0),
        reviewQueue: [],
        decisions: project.decisions.map((d) => ({ ...d, projectKey: state.projectKey })),
        projects: [state.projectKey],
      };
      // Fill the review queue for this project from the global resolver when available.
      try {
        const global = await invoke('getGlobalOverview');
        state.overview.reviewQueue = global.reviewQueue.filter((r) => r.projectKey === state.projectKey);
      } catch { /* queue stays empty; project page still works */ }
    } else {
      state.overview = await invoke('getGlobalOverview');
    }
    setStatus('');
    renderCurrentView();
  } catch (e) {
    setStatus(`DecisionDNA failed to load: ${e.message}`, true);
    content().innerHTML = '';
    content().append(el('div', { class: 'empty-state' },
      el('h2', { text: 'Something went wrong' }),
      el('p', { text: e.message }),
      el('button', { class: 'btn', type: 'button', onclick: () => loadOverview() }, 'Retry')));
  }
}

async function init() {
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => switchView(t.dataset.view)));
  document.getElementById('refresh').addEventListener('click', () => loadOverview());
  try {
    const context = await view.getContext();
    const pk = context?.platformContext?.projectKey ?? context?.extension?.project?.key ?? null;
    state.projectKey = pk;
    state.isProjectPage = Boolean(context?.moduleKey?.includes('project-page')) || Boolean(pk && !context?.moduleKey?.includes('global'));
  } catch { /* default: global view */ }
  try {
    const info = await invoke('getSiteInfo');
    state.baseUrl = info.baseUrl;
  } catch { /* links degrade to plain labels */ }
  await loadOverview();
}

init();
