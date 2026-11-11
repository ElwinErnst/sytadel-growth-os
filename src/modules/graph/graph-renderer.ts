import { DomainGraph } from './graph.types';

/**
 * Pure rendering of a `DomainGraph` into either raw JSON or a self-contained
 * "constellation" HTML document. No DI, no I/O, no `Date.now()`/`Math.random`
 * here — everything comes from the graph passed in, so output is fully
 * deterministic for a given input (the browser-side twinkle animation uses
 * `Math.random`, but that is client runtime code, not this generator).
 *
 * SECURITY: every label/sublabel/meta value in the graph is UNTRUSTED data —
 * it can come from fetched pages or operator-typed notes. It is embedded as
 * JSON inside an inline `<script>` tag, which means the HTML tokenizer will
 * end that element on the first literal `</script` sequence regardless of
 * the script's `type` attribute. `safeJsonForScript` neutralizes that (and
 * generic HTML injection) by escaping `<`, `>`, `&`, U+2028 and U+2029 to
 * `\uXXXX` sequences, which are valid inside a JSON string and decoded back
 * by `JSON.parse` on the client — but never form an actual `<` character in
 * the HTML source, so they can never close or open a tag. All UI copy pulled
 * from the graph is then written to the DOM exclusively through
 * `textContent` or canvas `fillText`, never `innerHTML`.
 */

/**
 * Escape a JSON-serializable value for safe embedding inside an inline
 * `<script>` element. See the module doc comment for why this is required.
 */
export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Raw JSON export — a straight, readable dump of the graph. */
export function renderGraphJson(graph: DomainGraph): string {
  return JSON.stringify(graph, null, 2);
}

/**
 * A complete, self-contained HTML document: the graph data is baked in (no
 * fetch, no external libraries, no network), rendered as a dark "departments
 * around a core" constellation on a `<canvas>`. Works opened directly from
 * disk (`file://`).
 */
export function renderConstellationHtml(graph: DomainGraph): string {
  const dataJson = safeJsonForScript(graph);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Sytadel Growth OS — Constellation</title>
<style>
${CSS}
</style>
</head>
<body>
<div id="header">
  <div id="hdr-title"></div>
  <div id="hdr-stats"></div>
</div>
<canvas id="starfield"></canvas>
<canvas id="graph"></canvas>
<div id="tooltip"></div>
<div id="legend">
  ${LEGEND_HTML}
</div>
<div id="empty-caption">No data yet — ingest evidence and run analysis to populate this map.</div>
<script id="graph-data" type="application/json">${dataJson}</script>
<script>
${CLIENT_JS}
</script>
</body>
</html>
`;
}

const LEGEND_ROWS: Array<{ color: string; label: string }> = [
  { color: 'rgba(255,255,255,0.9)', label: 'Workspace (core)' },
  { color: 'rgba(103,232,249,0.9)', label: 'Evidence' },
  { color: 'rgba(251,191,36,0.9)', label: 'Signal' },
  { color: 'rgba(196,181,253,0.9)', label: 'Brief' },
  { color: 'rgba(110,231,183,0.9)', label: 'ICP' },
  { color: 'rgba(251,113,133,0.9)', label: 'Account' },
  { color: 'rgba(148,163,184,0.9)', label: 'Run' },
];

// Legend copy is fixed, project-authored text (not graph data), so it is safe
// to inline directly as static markup.
const LEGEND_HTML = LEGEND_ROWS.map(
  (row) =>
    `<div class="legend-row"><span class="legend-dot" style="background:${row.color}"></span>${row.label}</div>`,
).join('\n  ');

const CSS = `
:root { color-scheme: dark; }
html, body {
  margin: 0; padding: 0; width: 100%; height: 100%;
  background: #05070a; overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #e6edf3;
}
#starfield, #graph { position: fixed; top: 0; left: 0; width: 100%; height: 100%; }
#graph { cursor: grab; }
#graph:active { cursor: grabbing; }
#header {
  position: fixed; top: 0; left: 0; right: 0; padding: 18px 24px;
  display: flex; justify-content: space-between; align-items: baseline;
  pointer-events: none; z-index: 5;
  background: linear-gradient(to bottom, rgba(5,7,10,0.85), rgba(5,7,10,0));
}
#hdr-title { font-size: 15px; letter-spacing: 2px; text-transform: uppercase; color: #f0f4f8; }
#hdr-stats { font-size: 11px; color: #8691a1; }
#legend {
  position: fixed; bottom: 18px; left: 24px; z-index: 5; font-size: 11px;
  color: #c3cbd6; display: flex; flex-direction: column; gap: 4px; pointer-events: none;
}
.legend-row { display: flex; align-items: center; gap: 8px; }
.legend-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
#tooltip {
  position: fixed; display: none; z-index: 10; max-width: 320px;
  padding: 10px 12px; background: rgba(10,14,20,0.94);
  border: 1px solid rgba(255,255,255,0.12); border-radius: 6px;
  pointer-events: none; font-size: 12px; line-height: 1.5;
  box-shadow: 0 8px 24px rgba(0,0,0,0.5);
}
.tt-title { font-size: 13px; color: #f0f4f8; margin-bottom: 2px; }
.tt-type { text-transform: uppercase; letter-spacing: 1px; font-size: 10px; color: #8691a1; margin-bottom: 4px; }
.tt-sub { color: #aebac9; margin-bottom: 4px; word-break: break-all; }
.tt-meta { color: #8691a1; }
#empty-caption {
  position: fixed; top: 54%; left: 50%; transform: translate(-50%, -50%);
  display: none; font-size: 12px; letter-spacing: 1px; text-transform: uppercase;
  color: #5b6472; z-index: 4;
}
`;

// Client runtime JS: plain ES5-ish, no build step, no external libs. Reads
// the embedded #graph-data payload and renders it. Deliberately avoids
// template literals/backticks so it can be embedded as a plain string.
const CLIENT_JS = `
(function () {
  'use strict';

  function getGraph() {
    var el = document.getElementById('graph-data');
    try {
      return JSON.parse(el.textContent);
    } catch (e) {
      return { workspace: { id: '', slug: '', name: 'unknown' }, nodes: [], edges: [], generatedAt: '', stats: {} };
    }
  }

  var graph = getGraph();
  document.title = 'Constellation - ' + ((graph.workspace && graph.workspace.name) ? graph.workspace.name : 'Growth OS');

  var TYPE_COLOR = {
    workspace: 'rgba(255,255,255,0.9)',
    evidence: 'rgba(103,232,249,0.85)',
    signal: 'rgba(251,191,36,0.85)',
    brief: 'rgba(196,181,253,0.85)',
    icp: 'rgba(110,231,183,0.85)',
    account: 'rgba(251,113,133,0.85)',
    run: 'rgba(148,163,184,0.85)'
  };

  var HUB_ORDER = ['evidence', 'signal', 'brief', 'icp', 'account', 'run'];
  var HUB_LABELS = {
    evidence: 'EVIDENCE',
    signal: 'SIGNALS',
    brief: 'BRIEFS',
    icp: 'ICPS',
    account: 'ACCOUNTS',
    run: 'RUNS'
  };

  // --- Layout (deterministic, derived only from the embedded data) ---------
  var core = null;
  var others = [];
  for (var i = 0; i < graph.nodes.length; i++) {
    var n = graph.nodes[i];
    if (n.type === 'workspace') { core = n; } else { others.push(n); }
  }

  var byType = {};
  for (var h = 0; h < HUB_ORDER.length; h++) byType[HUB_ORDER[h]] = [];
  for (var j = 0; j < others.length; j++) {
    var node = others[j];
    if (byType[node.type]) byType[node.type].push(node);
  }

  var activeHubs = [];
  for (var k = 0; k < HUB_ORDER.length; k++) {
    if (byType[HUB_ORDER[k]].length > 0) activeHubs.push(HUB_ORDER[k]);
  }

  var CORE_RADIUS = 46;
  var HUB_RING = 260;
  var MEMBER_RING = 120;

  var positions = {};
  if (core) positions[core.id] = { x: 0, y: 0 };

  var hubCount = activeHubs.length;
  var hubPositions = {};
  for (var a = 0; a < hubCount; a++) {
    var type = activeHubs[a];
    var angle = (a / hubCount) * Math.PI * 2 - Math.PI / 2;
    var hx = Math.cos(angle) * HUB_RING;
    var hy = Math.sin(angle) * HUB_RING;
    hubPositions[type] = { x: hx, y: hy, angle: angle };

    var members = byType[type];
    var spread = Math.min(Math.PI / 3, 0.14 * members.length + 0.1);
    for (var m = 0; m < members.length; m++) {
      var memberAngle = angle + (members.length === 1 ? 0 : ((m / (members.length - 1)) - 0.5) * spread);
      var radius = HUB_RING + MEMBER_RING * (0.6 + 0.5 * ((m % 5) / 5));
      positions[members[m].id] = {
        x: Math.cos(memberAngle) * radius,
        y: Math.sin(memberAngle) * radius
      };
    }
  }

  // --- Canvas setup ----------------------------------------------------------
  var starCanvas = document.getElementById('starfield');
  var graphCanvas = document.getElementById('graph');
  var starCtx = starCanvas.getContext('2d');
  var graphCtx = graphCanvas.getContext('2d');

  var view = { scale: 1, panX: 0, panY: 0 };

  function resize() {
    var w = window.innerWidth, hgt = window.innerHeight;
    var dpr = window.devicePixelRatio || 1;
    [starCanvas, graphCanvas].forEach(function (c) {
      c.width = w * dpr;
      c.height = hgt * dpr;
      c.style.width = w + 'px';
      c.style.height = hgt + 'px';
    });
    starCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    graphCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // --- Starfield (purely decorative; Math.random is fine here — client runtime, not the generator) ---
  var stars = [];
  (function buildStars() {
    var count = 260;
    for (var s = 0; s < count; s++) {
      stars.push({
        x: Math.random(),
        y: Math.random(),
        r: Math.random() * 1.2 + 0.2,
        phase: Math.random() * Math.PI * 2,
        speed: 0.5 + Math.random() * 1.5
      });
    }
  })();

  var startTime = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  function drawStars(now) {
    var w = window.innerWidth, hgt = window.innerHeight;
    starCtx.clearRect(0, 0, w, hgt);
    var grad = starCtx.createRadialGradient(w / 2, hgt / 2, 0, w / 2, hgt / 2, Math.max(w, hgt) * 0.75);
    grad.addColorStop(0, '#0a0e14');
    grad.addColorStop(1, '#05070a');
    starCtx.fillStyle = grad;
    starCtx.fillRect(0, 0, w, hgt);

    var t = (now - startTime) / 1000;
    for (var i = 0; i < stars.length; i++) {
      var st = stars[i];
      var twinkle = 0.5 + 0.5 * Math.sin(t * st.speed + st.phase);
      starCtx.beginPath();
      starCtx.fillStyle = 'rgba(255,255,255,' + (0.15 + 0.5 * twinkle).toFixed(3) + ')';
      starCtx.arc(st.x * w, st.y * hgt, st.r, 0, Math.PI * 2);
      starCtx.fill();
    }
  }

  // --- Graph drawing -----------------------------------------------------
  var EDGE_COLOR = {
    'evidence-signal': 'rgba(103,232,249,0.22)',
    'signal-brief': 'rgba(196,181,253,0.22)',
    'signal-icp': 'rgba(110,231,183,0.22)',
    'icp-account': 'rgba(251,113,133,0.22)',
    'run-signal': 'rgba(148,163,184,0.18)',
    'run-brief': 'rgba(148,163,184,0.18)'
  };

  function drawGraph() {
    var w = window.innerWidth, hgt = window.innerHeight;
    graphCtx.clearRect(0, 0, w, hgt);
    graphCtx.save();
    graphCtx.translate(w / 2 + view.panX, hgt / 2 + view.panY);
    graphCtx.scale(view.scale, view.scale);

    for (var hi = 0; hi < activeHubs.length; hi++) {
      var ht = activeHubs[hi];
      var hp = hubPositions[ht];
      graphCtx.beginPath();
      graphCtx.fillStyle = 'rgba(255,255,255,0.03)';
      graphCtx.arc(hp.x, hp.y, 70, 0, Math.PI * 2);
      graphCtx.fill();
    }

    graphCtx.lineWidth = 1 / view.scale;
    for (var ei = 0; ei < graph.edges.length; ei++) {
      var edge = graph.edges[ei];
      var from = positions[edge.from];
      var to = positions[edge.to];
      if (!from || !to) continue;
      var mx = (from.x + to.x) / 2;
      var my = (from.y + to.y) / 2;
      var dx = to.x - from.x, dy = to.y - from.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / len, ny = dx / len;
      var bow = Math.min(40, len * 0.12);
      var cx = mx + nx * bow, cy = my + ny * bow;

      graphCtx.beginPath();
      graphCtx.strokeStyle = EDGE_COLOR[edge.kind] || 'rgba(255,255,255,0.12)';
      graphCtx.moveTo(from.x, from.y);
      graphCtx.quadraticCurveTo(cx, cy, to.x, to.y);
      graphCtx.stroke();
    }

    graphCtx.font = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    graphCtx.fillStyle = 'rgba(255,255,255,0.45)';
    graphCtx.textAlign = 'center';
    for (var hj = 0; hj < activeHubs.length; hj++) {
      var htype = activeHubs[hj];
      var hpp = hubPositions[htype];
      var label = HUB_LABELS[htype] || htype.toUpperCase();
      drawSpacedText(label, hpp.x, hpp.y - 84);
    }

    for (var pi = 0; pi < graph.nodes.length; pi++) {
      var pnode = graph.nodes[pi];
      var pos = positions[pnode.id];
      if (!pos) continue;
      var radius = pnode.type === 'workspace' ? CORE_RADIUS : 5;
      var color = TYPE_COLOR[pnode.type] || 'rgba(255,255,255,0.7)';
      drawGlowNode(pos.x, pos.y, radius, color, pnode.type === 'workspace');
    }

    graphCtx.restore();
  }

  function drawSpacedText(text, x, y) {
    var spacing = 2.5;
    var widths = [];
    var total = 0;
    for (var i = 0; i < text.length; i++) {
      var cw = graphCtx.measureText(text[i]).width;
      widths.push(cw);
      total += cw + spacing;
    }
    total -= spacing;
    var cx = x - total / 2;
    graphCtx.textAlign = 'left';
    for (var j = 0; j < text.length; j++) {
      graphCtx.fillText(text[j], cx, y);
      cx += widths[j] + spacing;
    }
    graphCtx.textAlign = 'center';
  }

  function drawGlowNode(x, y, radius, color, isCore) {
    if (isCore) {
      var glow = graphCtx.createRadialGradient(x, y, 0, x, y, radius * 3);
      glow.addColorStop(0, 'rgba(255,255,255,0.35)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      graphCtx.beginPath();
      graphCtx.fillStyle = glow;
      graphCtx.arc(x, y, radius * 3, 0, Math.PI * 2);
      graphCtx.fill();

      var dots = 18;
      for (var d = 0; d < dots; d++) {
        var da = (d / dots) * Math.PI * 2;
        var dr = radius * 0.5 * ((d % 3) / 2 + 0.3);
        graphCtx.beginPath();
        graphCtx.fillStyle = 'rgba(255,255,255,0.8)';
        graphCtx.arc(x + Math.cos(da) * dr, y + Math.sin(da) * dr, 1.4, 0, Math.PI * 2);
        graphCtx.fill();
      }
    }
    var halo = graphCtx.createRadialGradient(x, y, 0, x, y, radius * 2.4);
    halo.addColorStop(0, color);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    graphCtx.beginPath();
    graphCtx.fillStyle = halo;
    graphCtx.arc(x, y, radius * 2.4, 0, Math.PI * 2);
    graphCtx.fill();

    graphCtx.beginPath();
    graphCtx.fillStyle = color;
    graphCtx.arc(x, y, Math.max(2, radius * 0.5), 0, Math.PI * 2);
    graphCtx.fill();
  }

  // --- Interaction: pan, zoom, hover tooltip ------------------------------
  var tooltip = document.getElementById('tooltip');
  var dragging = false;
  var lastX = 0, lastY = 0;

  graphCanvas.addEventListener('mousedown', function (e) {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('mouseup', function () { dragging = false; });
  window.addEventListener('mousemove', function (e) {
    if (dragging) {
      view.panX += e.clientX - lastX;
      view.panY += e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      return;
    }
    hoverAt(e.clientX, e.clientY);
  });
  graphCanvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    var delta = -e.deltaY * 0.001;
    view.scale = Math.min(4, Math.max(0.25, view.scale * (1 + delta)));
  }, { passive: false });

  function hitTest(clientX, clientY) {
    var w = window.innerWidth, hgt = window.innerHeight;
    var x = (clientX - w / 2 - view.panX) / view.scale;
    var y = (clientY - hgt / 2 - view.panY) / view.scale;
    var best = null, bestDist = 14 / view.scale;
    for (var i = 0; i < graph.nodes.length; i++) {
      var node = graph.nodes[i];
      var pos = positions[node.id];
      if (!pos) continue;
      var dx = pos.x - x, dy = pos.y - y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var r = (node.type === 'workspace' ? CORE_RADIUS : 5) + 6;
      if (dist < r && dist < bestDist) { best = node; bestDist = dist; }
    }
    return best;
  }

  function hoverAt(clientX, clientY) {
    var hit = hitTest(clientX, clientY);
    if (!hit) { tooltip.style.display = 'none'; return; }
    renderTooltip(hit, clientX, clientY);
  }

  function renderTooltip(node, x, y) {
    while (tooltip.firstChild) tooltip.removeChild(tooltip.firstChild);

    var title = document.createElement('div');
    title.className = 'tt-title';
    title.textContent = node.label;
    tooltip.appendChild(title);

    var type = document.createElement('div');
    type.className = 'tt-type';
    type.textContent = node.type;
    tooltip.appendChild(type);

    if (node.sublabel) {
      var sub = document.createElement('div');
      sub.className = 'tt-sub';
      sub.textContent = node.sublabel;
      tooltip.appendChild(sub);
    }

    if (node.meta) {
      var keys = Object.keys(node.meta);
      for (var i = 0; i < keys.length; i++) {
        var row = document.createElement('div');
        row.className = 'tt-meta';
        row.textContent = keys[i] + ': ' + node.meta[keys[i]];
        tooltip.appendChild(row);
      }
    }

    tooltip.style.display = 'block';
    tooltip.style.left = (x + 16) + 'px';
    tooltip.style.top = (y + 16) + 'px';
  }

  // --- Header + stats (textContent only) ----------------------------------
  var titleEl = document.getElementById('hdr-title');
  var statsEl = document.getElementById('hdr-stats');
  titleEl.textContent = (graph.workspace && graph.workspace.name) ? graph.workspace.name : 'Growth OS';
  var statsParts = [];
  var statKeys = Object.keys(graph.stats || {});
  for (var sk = 0; sk < statKeys.length; sk++) {
    statsParts.push(statKeys[sk] + '=' + graph.stats[statKeys[sk]]);
  }
  statsEl.textContent = statsParts.join('   ');

  var emptyEl = document.getElementById('empty-caption');
  if (graph.nodes.length <= 1) {
    emptyEl.style.display = 'block';
  }

  // --- Animation loop -------------------------------------------------------
  function frame(now) {
    drawStars(now);
    drawGraph();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
`;
