/**
 * Pure SVG Clinical Visualizations (Zero external charting libraries, crisp vector rendering)
 * 1. Interactive Medication Interaction Network Graph
 * 2. Live FDA FAERS Co-Administration Adverse Event Bar Chart
 * 3. Flesch-Kincaid Readability Grade Comparison Bar
 */

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(str, max = 26) {
  const s = String(str || '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/**
 * 1. Interactive SVG Drug Interaction Network Graph
 */
export function renderInteractionNetworkSvg(uniqueItems, findings) {
  if (!uniqueItems || uniqueItems.length === 0) {
    return `<div class="chart-empty">Add medications to visualize interaction paths.</div>`;
  }

  const width = 560;
  const height = 304;
  const cx = width / 2;
  const cy = height / 2 + 10;
  const n = uniqueItems.length;
  const rx = n <= 2 ? 145 : n <= 4 ? 172 : 192;
  const ry = n <= 2 ? 40 : n <= 4 ? 84 : 92;

  // Position nodes cleanly around an ellipse for balanced spacing
  const positions = new Map();
  uniqueItems.forEach((item, idx) => {
    const angle = n === 1
      ? 0
      : n === 2
      ? idx * Math.PI
      : -Math.PI / 2 + (2 * Math.PI * idx) / n;
    const x = n === 1 ? cx : cx + Math.cos(angle) * rx;
    const y = n === 1 ? cy : cy + Math.sin(angle) * ry;
    positions.set(item.id, { x, y, item });
  });

  // Track worst severity per node for clean dot/ring tinting
  const nodeRisk = new Map();
  const rank = { major: 3, moderate: 2, timing: 1, clear: 0 };
  for (const f of findings) {
    const ids = f.involvedIds || f.pair || [];
    for (const id of ids) {
      const prev = nodeRisk.get(id) || 'clear';
      if ((rank[f.severity] || 0) > (rank[prev] || 0)) {
        nodeRisk.set(id, f.severity);
      }
    }
  }

  const edgeColor = {
    major: '#dc2626',
    moderate: '#d97706',
    timing: '#2563eb',
  };

  // Deduplicate visual edges between the same node pair (show highest severity)
  const edgeMap = new Map();
  for (const f of findings) {
    if (!f.pair || f.pair.length < 2) continue;
    const [a, b] = f.pair;
    if (!positions.has(a) || !positions.has(b)) continue;
    const key = [a, b].sort().join('||');
    const existing = edgeMap.get(key);
    if (!existing || (rank[f.severity] || 0) > (rank[existing.severity] || 0)) {
      edgeMap.set(key, f);
    }
  }

  let edgesSvg = '';
  for (const f of edgeMap.values()) {
    const [a, b] = f.pair;
    const p1 = positions.get(a);
    const p2 = positions.get(b);
    const stroke = edgeColor[f.severity] || '#64748b';
    const dash =
      f.severity === 'moderate'
        ? 'stroke-dasharray="7 5"'
        : f.severity === 'timing'
        ? 'stroke-dasharray="3 4"'
        : '';

    if (a === b) {
      // Self-loop pill above node for hidden duplicate ingredient
      edgesSvg += `
        <g class="net-edge" data-finding-id="${escapeHtml(f.id)}" tabindex="0" role="button" aria-label="${escapeHtml(f.title)}">
          <path d="M ${(p1.x - 16).toFixed(1)} ${(p1.y - 21).toFixed(1)} C ${(p1.x - 26).toFixed(1)} ${(p1.y - 46).toFixed(1)}, ${(p1.x + 26).toFixed(1)} ${(p1.y - 46).toFixed(1)}, ${(p1.x + 16).toFixed(1)} ${(p1.y - 21).toFixed(1)}"
                fill="none" stroke="${stroke}" stroke-width="2.4" />
          <rect x="${(p1.x - 28).toFixed(1)}" y="${(p1.y - 54).toFixed(1)}" width="56" height="17" rx="8.5" fill="#fef2f2" stroke="${stroke}" stroke-width="1.3" />
          <text x="${p1.x.toFixed(1)}" y="${(p1.y - 42.5).toFixed(1)}" text-anchor="middle" class="net-edge-tag" fill="${stroke}">2× DUP</text>
        </g>`;
      continue;
    }

    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    // Slight curve toward center for aesthetics when many nodes exist
    const qx = mx + (cx - mx) * 0.14;
    const qy = my + (cy - my) * 0.14;
    const tag =
      f.severity === 'major'
        ? 'MAJOR'
        : f.severity === 'timing'
        ? '4h GAP'
        : 'MOD';

    edgesSvg += `
      <g class="net-edge" data-finding-id="${escapeHtml(f.id)}" tabindex="0" role="button" aria-label="${escapeHtml(f.title)}">
        <path d="M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${qx.toFixed(1)} ${qy.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}"
              fill="none" stroke="${stroke}" stroke-width="${f.severity === 'major' ? '3' : '2.2'}" ${dash} opacity="0.88" />
        <rect x="${(qx - 25).toFixed(1)}" y="${(qy - 9).toFixed(1)}" width="50" height="18" rx="9" fill="#ffffff" stroke="${stroke}" stroke-width="1.3" />
        <text x="${qx.toFixed(1)}" y="${(qy + 3.5).toFixed(1)}" text-anchor="middle" class="net-edge-tag" fill="${stroke}">${tag}</text>
      </g>`;
  }

  let nodesSvg = '';
  for (const [id, pos] of positions.entries()) {
    const risk = nodeRisk.get(id) || 'clear';
    const ring =
      risk === 'major'
        ? '#dc2626'
        : risk === 'moderate'
        ? '#d97706'
        : risk === 'timing'
        ? '#2563eb'
        : '#0d9488';
    const fill =
      risk === 'major'
        ? '#fef2f2'
        : risk === 'moderate'
        ? '#fffbeb'
        : risk === 'timing'
        ? '#eff6ff'
        : '#f0fdfa';

    const shortName = pos.item.displayName.replace(/\s*\([^)]*\)/g, '');
    const label = truncate(shortName, 17);
    const pillW = Math.max(92, Math.min(150, label.length * 7.4 + 28));
    const sub = pos.item.atc || (pos.item.rxcui ? `Rx ${pos.item.rxcui}` : 'Verified');

    nodesSvg += `
      <g class="net-node" data-drug-id="${escapeHtml(id)}">
        <rect x="${(pos.x - pillW / 2).toFixed(1)}" y="${(pos.y - 21).toFixed(1)}" width="${pillW.toFixed(1)}" height="42" rx="12"
              fill="${fill}" stroke="${ring}" stroke-width="1.8" />
        <circle cx="${(pos.x - pillW / 2 + 12).toFixed(1)}" cy="${(pos.y - 5).toFixed(1)}" r="4" fill="${ring}" />
        <text x="${(pos.x + 5).toFixed(1)}" y="${(pos.y - 1).toFixed(1)}" text-anchor="middle" class="net-node-label">${escapeHtml(label)}</text>
        <text x="${pos.x.toFixed(1)}" y="${(pos.y + 13).toFixed(1)}" text-anchor="middle" class="net-node-sub">${escapeHtml(sub)}</text>
      </g>`;
  }

  return `
    <svg viewBox="0 0 ${width} ${height}" class="network-svg" role="img" aria-label="Medication interaction network graph">
      ${edgesSvg}
      ${nodesSvg}
    </svg>
    <div class="chart-legend">
      <span class="legend-item"><span class="dot dot-major"></span>Major</span>
      <span class="legend-item"><span class="dot dot-moderate"></span>Moderate</span>
      <span class="legend-item"><span class="dot dot-timing"></span>4h Spacing</span>
      <span class="legend-item"><span class="dot dot-clear"></span>Clear</span>
    </div>
  `;
}

/**
 * 2. Live FDA FAERS Co-Administration Adverse Event Horizontal Bar Chart (SVG)
 */
export function renderFaersBarSvg(faersData) {
  if (!faersData || !faersData.reactions || faersData.reactions.length === 0) {
    return `<div class="chart-empty">No live FDA FAERS co-administration reports returned for this pair (or offline).</div>`;
  }

  const items = faersData.reactions.slice(0, 6);
  const maxVal = Math.max(1, ...items.map((r) => r.count));
  const rowH = 30;
  const padTop = 8;
  const width = 520;
  const labelW = 200;
  const countW = 58;
  const barMaxW = width - labelW - countW - 16;
  const height = padTop + items.length * rowH + 6;

  let rows = '';
  items.forEach((r, idx) => {
    const y = padTop + idx * rowH;
    const bw = Math.max(6, Math.round((r.count / maxVal) * barMaxW));
    const prettyTerm = r.term
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());

    rows += `
      <g>
        <text x="${labelW - 10}" y="${y + 17}" text-anchor="end" class="faers-label">${escapeHtml(truncate(prettyTerm, 28))}</text>
        <rect x="${labelW}" y="${y + 5}" width="${barMaxW}" height="16" rx="4" fill="#eef2f6" />
        <rect x="${labelW}" y="${y + 5}" width="${bw}" height="16" rx="4" fill="${idx === 0 ? '#dc2626' : idx < 3 ? '#0d9488' : '#3b82f6'}" />
        <text x="${labelW + barMaxW + 8}" y="${y + 17}" class="faers-count">${r.count.toLocaleString()}</text>
      </g>`;
  });

  return `
    <div class="faers-meta-row">
      <span class="pill pill-info">${escapeHtml(faersData.pair.join(' + '))}</span>
      <span class="meta-figure">${faersData.totalTopReports.toLocaleString()} top co-reports</span>
      ${faersData.lastUpdated ? `<span class="meta-muted">FAERS ${escapeHtml(faersData.lastUpdated)}</span>` : ''}
    </div>
    <svg viewBox="0 0 ${width} ${height}" class="faers-svg" role="img" aria-label="FDA FAERS co-reported adverse events bar chart">
      ${rows}
    </svg>
    <p class="chart-footnote">${escapeHtml(faersData.disclaimer)}</p>
  `;
}

/**
 * 3. Flesch-Kincaid Readability Compression Comparison Bar
 */
export function renderReadabilityMeter(readability) {
  if (!readability || !readability.hasComparison) {
    return `<div class="chart-empty">Add medications to measure FDA label vs. plain-language reading grade.</div>`;
  }

  const fdaPct = Math.min(100, Math.round((readability.fda.fkGrade / 18) * 100));
  const plainPct = Math.min(100, Math.round((readability.plain.fkGrade / 18) * 100));
  const dropText =
    readability.gradeDrop > 0
      ? `-${readability.gradeDrop.toFixed(1)} grades (${readability.reductionPct}% simpler)`
      : 'Plain-language verified';

  return `
    <div class="readability-box">
      <div class="readability-head">
        <span class="section-mini-label">Flesch-Kincaid Grade Level</span>
        <span class="pill pill-clear">${escapeHtml(dropText)}</span>
      </div>
      <div class="meter-row">
        <span class="meter-label">FDA Package Insert</span>
        <div class="meter-track"><div class="meter-fill meter-fda" style="width:${fdaPct}%"></div></div>
        <span class="meter-val">Grade ${readability.fda.fkGrade.toFixed(1)}</span>
      </div>
      <div class="meter-row">
        <span class="meter-label">MedVerity Plain Guide</span>
        <div class="meter-track"><div class="meter-fill meter-plain" style="width:${plainPct}%"></div></div>
        <span class="meter-val">Grade ${readability.plain.fkGrade.toFixed(1)}</span>
      </div>
    </div>
  `;
}
