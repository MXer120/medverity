import { DRUG_CATALOG, DRUG_BY_ID, MULTI_INGREDIENT_PRODUCTS, CLINICAL_PRESETS } from '../data/drugs.js';
import { MYTH_CHECKS } from '../data/myths.js';
import { t } from '../data/i18n.js';
import { analyzeRegimen, analyzeMythClaim } from '../engine/clinicalEngine.js';
import { enrichRegimenLive, fetchOpenFdaFaersPair } from '../engine/apiClient.js';
import { renderInteractionNetworkSvg, renderFaersBarSvg, renderReadabilityMeter } from './charts.js';

const STORAGE_KEY = 'medverity_state_v1';

const state = {
  lang: 'en',
  activeTab: 'verify',
  patientAgeGroup: 'senior',
  regimen: ['warfarin', 'aspirin', 'ibuprofen', 'lisinopril'],
  activePresetId: 'senior-polypharmacy',
  liveDataMap: {},
  faersData: null,
  telemetry: { live: 0, cached: 0, offline: 0, sourcesActive: [] },
  isChecking: false,
  takenToday: {},
  highContrast: false,
  largeText: false,
  isSpeaking: false,
  mythResult: null,
  lastAnalysis: null,
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.remove('visible'), 2600);
}

function saveLocalState() {
  try {
    const payload = {
      lang: state.lang,
      patientAgeGroup: state.patientAgeGroup,
      regimen: state.regimen,
      takenDate: todayKey(),
      takenToday: state.takenToday,
      highContrast: state.highContrast,
      largeText: state.largeText,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage unavailable
  }
}

function loadLocalState() {
  // Check URL hash first for shareable non-PII drug lists (#meds=warfarin,ibuprofen&age=senior)
  const hash = window.location.hash || '';
  if (hash.startsWith('#meds=')) {
    const params = new URLSearchParams(hash.slice(1));
    const meds = (params.get('meds') || '')
      .split(',')
      .map((s) => decodeURIComponent(s).trim())
      .filter(Boolean);
    if (meds.length > 0) {
      state.regimen = meds;
      state.activePresetId = null;
      const age = params.get('age');
      if (age) state.patientAgeGroup = age;
      const tab = params.get('tab');
      if (tab && ['verify', 'myths', 'schedule', 'carecard'].includes(tab)) {
        state.activeTab = tab;
      }
      return;
    }
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.lang) state.lang = saved.lang;
    if (saved.patientAgeGroup) state.patientAgeGroup = saved.patientAgeGroup;
    if (Array.isArray(saved.regimen) && saved.regimen.length > 0) {
      state.regimen = saved.regimen;
      state.activePresetId = null;
    }
    if (saved.takenDate === todayKey() && saved.takenToday) {
      state.takenToday = saved.takenToday;
    }
    if (saved.highContrast) state.highContrast = true;
    if (saved.largeText) state.largeText = true;
  } catch {
    // Ignore corrupt local state
  }
}

function applyAccessibilityAndI18n() {
  document.documentElement.lang = state.lang;
  document.documentElement.setAttribute('data-contrast', state.highContrast ? 'high' : 'normal');
  document.documentElement.setAttribute('data-text', state.largeText ? 'large' : 'normal');

  const langSel = document.getElementById('langSelect');
  if (langSel) langSel.value = state.lang;

  document.getElementById('contrastBtn')?.setAttribute('aria-pressed', String(state.highContrast));
  document.getElementById('largeTextBtn')?.setAttribute('aria-pressed', String(state.largeText));
  const speakBtn = document.getElementById('readAloudBtn');
  if (speakBtn) {
    speakBtn.setAttribute('aria-pressed', String(state.isSpeaking));
    speakBtn.textContent = state.isSpeaking ? t(state.lang, 'stopAudioBtn') : t(state.lang, 'readAloudBtn');
  }

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(state.lang, key);
  });

  const drugInput = document.getElementById('drugInput');
  if (drugInput) drugInput.placeholder = t(state.lang, 'addPlaceholder');
  const mythInput = document.getElementById('mythInput');
  if (mythInput) mythInput.placeholder = t(state.lang, 'mythPlaceholder');

  document.querySelectorAll('.seg-btn[data-age]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-age') === state.patientAgeGroup));
  });
}

function setApiStatusUi(mode, label) {
  const badge = document.getElementById('apiStatusBadge');
  const textEl = document.getElementById('apiStatusText');
  if (!badge || !textEl) return;
  const dot = badge.querySelector('.dot');
  if (dot) {
    dot.className = `dot ${mode === 'checking' ? 'dot-checking' : mode === 'live' ? 'dot-live' : 'dot-moderate'}`;
  }
  textEl.textContent = label;
}

function renderPresets() {
  const grid = document.getElementById('presetGrid');
  if (!grid) return;
  grid.innerHTML = CLINICAL_PRESETS.map((p) => {
    const activeClass = state.activePresetId === p.id ? 'active' : '';
    return `
      <button type="button" class="preset-btn ${activeClass}" data-preset="${escapeHtml(p.id)}" title="${escapeHtml(p.summary)}">
        <span class="preset-name">${escapeHtml(p.label)}</span>
        <span class="pill pill-${escapeHtml(p.badgeType)}">${escapeHtml(p.tag)}</span>
      </button>`;
  }).join('');
}

function renderAll() {
  const analysis = analyzeRegimen(state.regimen, {
    patientAgeGroup: state.patientAgeGroup,
    liveDataMap: state.liveDataMap,
    lang: state.lang,
  });
  state.lastAnalysis = analysis;

  // 1. Update KPI strip
  document.getElementById('kpiMedsVal').textContent = String(analysis.counts.items);
  document.getElementById('kpiMedsSub').textContent =
    analysis.counts.boxedWarnings > 0
      ? `${analysis.counts.boxedWarnings} FDA boxed warning`
      : 'RxNorm normalized';

  document.getElementById('kpiMajorVal').textContent = String(analysis.counts.major);
  document.getElementById('kpiMajorSub').textContent = `${analysis.counts.moderate} moderate · ${analysis.counts.populationAlerts} age/pop`;

  document.getElementById('kpiTimingVal').textContent = String(analysis.counts.timing);
  document.getElementById('kpiTimingSub').textContent =
    analysis.schedule.spacingResolutions.length > 0
      ? `${analysis.schedule.spacingResolutions.length} auto-spaced`
      : '24h schedule ready';

  if (analysis.readability?.hasComparison) {
    document.getElementById('kpiReadVal').textContent =
      analysis.readability.reductionPct > 0 ? `-${analysis.readability.reductionPct}%` : `G${analysis.readability.plain.fkGrade}`;
    document.getElementById('kpiReadSub').textContent =
      `G${analysis.readability.fda.fkGrade} → G${analysis.readability.plain.fkGrade}`;
  } else {
    document.getElementById('kpiReadVal').textContent = '—';
  }

  const activeGovSources = state.telemetry.sourcesActive.length;
  document.getElementById('kpiSourcesVal').textContent = `${activeGovSources}/6`;
  document.getElementById('kpiSourcesSub').textContent =
    activeGovSources > 0 ? state.telemetry.sourcesActive.slice(0, 2).join(' · ') : 'Offline core ready';

  // 2. Active Med Chips
  const chipList = document.getElementById('activeMedChips');
  if (state.regimen.length === 0) {
    chipList.innerHTML = `<span class="meta-muted">${escapeHtml(t(state.lang, 'emptyRegimen'))}</span>`;
  } else {
    chipList.innerHTML = state.regimen
      .map((raw, idx) => {
        const lower = raw.toLowerCase().trim();
        const combo = MULTI_INGREDIENT_PRODUCTS[lower];
        const item = analysis.uniqueItems.find(
          (u) => u.id === lower || u.inputLabel.toLowerCase() === lower || u.generic === lower
        );
        const code = combo
          ? `${combo.ingredients.length} actives`
          : item?.atc || (item?.rxcui ? `Rx ${item.rxcui}` : 'Live');
        const label = combo ? combo.displayName : item?.displayName || raw;
        const hasBox = item?.catalog?.boxedWarning || Boolean(state.liveDataMap[item?.id]?.fdaLabel?.boxedWarning);
        return `
          <span class="med-chip">
            <span class="dot ${hasBox ? 'dot-major' : 'dot-clear'}" title="${hasBox ? 'FDA Boxed Warning' : 'Active item'}"></span>
            <span>${escapeHtml(label)}</span>
            <span class="med-chip-code">${escapeHtml(code)}</span>
            <button type="button" class="chip-remove" data-remove-idx="${idx}" aria-label="Remove ${escapeHtml(label)}">&times;</button>
          </span>`;
      })
      .join('');
  }

  // Combination OTC decomposition notice
  const comboBox = document.getElementById('comboExpansionBox');
  if (analysis.combinationExpansions.length > 0) {
    comboBox.innerHTML = analysis.combinationExpansions
      .map(
        (c) => `
          <div class="combo-notice">
            <span class="pill pill-moderate">Multi-Ingredient OTC</span>
            <strong>${escapeHtml(c.product)}</strong>
            <span>→ ${escapeHtml(c.ingredients.join(' + '))}</span>
          </div>`
      )
      .join('');
  } else {
    comboBox.innerHTML = '';
  }

  renderPresets();

  // 3. Interaction Network SVG
  const netEl = document.getElementById('networkContainer');
  netEl.innerHTML = renderInteractionNetworkSvg(analysis.uniqueItems, analysis.findings);
  netEl.querySelectorAll('.net-edge').forEach((edgeEl) => {
    const focusFinding = () => {
      const fid = edgeEl.getAttribute('data-finding-id');
      const card = document.querySelector(`.finding-card[data-finding-id="${CSS.escape(fid)}"]`);
      if (card) {
        document.querySelectorAll('.finding-card.highlighted').forEach((c) => c.classList.remove('highlighted'));
        card.classList.add('highlighted');
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };
    edgeEl.addEventListener('click', focusFinding);
    edgeEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        focusFinding();
      }
    });
  });

  // 4. FDA FAERS Signal Chart
  const faersEl = document.getElementById('faersContainer');
  if (state.isChecking && !state.faersData) {
    faersEl.innerHTML = `<div class="chart-empty">Querying live OpenFDA FAERS pharmacovigilance database...</div>`;
  } else {
    faersEl.innerHTML = renderFaersBarSvg(state.faersData);
  }

  // 5. Verified Findings List
  const overallPill = document.getElementById('overallStatusPill');
  const statusMap = {
    major: ['pill-major', `${analysis.counts.major} ${t(state.lang, 'severityMajor')}`],
    moderate: ['pill-moderate', `${analysis.counts.moderate + analysis.counts.populationAlerts} ${t(state.lang, 'severityModerate')}`],
    timing: ['pill-timing', `${analysis.counts.timing} ${t(state.lang, 'severityTiming')}`],
    clear: ['pill-clear', t(state.lang, 'severitySafe')],
  };
  const [pillCls, pillLabel] = statusMap[analysis.overallStatus] || statusMap.clear;
  overallPill.className = `pill ${pillCls}`;
  overallPill.textContent = pillLabel;

  const findingsEl = document.getElementById('findingsContainer');
  if (analysis.uniqueItems.length < 2 && analysis.findings.length === 0) {
    findingsEl.innerHTML = `<div class="chart-empty">${escapeHtml(t(state.lang, 'emptyRegimen'))}</div>`;
  } else if (analysis.findings.length === 0) {
    findingsEl.innerHTML = `<div class="chart-empty">${escapeHtml(t(state.lang, 'noInteractions'))}</div>`;
  } else {
    findingsEl.innerHTML = analysis.findings
      .map((f) => {
        const sevPill =
          f.severity === 'major'
            ? `<span class="pill pill-major"><span class="dot dot-major"></span>${escapeHtml(t(state.lang, 'severityMajor'))}</span>`
            : f.severity === 'timing'
            ? `<span class="pill pill-timing"><span class="dot dot-timing"></span>${escapeHtml(t(state.lang, 'severityTiming'))}</span>`
            : `<span class="pill pill-moderate"><span class="dot dot-moderate"></span>${escapeHtml(t(state.lang, 'severityModerate'))}</span>`;

        const fdaQuoteHtml = f.fdaQuote
          ? `
            <div class="fda-quote-box">
              <div class="fda-quote-head">
                <span>Verbatim Live FDA SPL (${escapeHtml(f.fdaQuote.sourceDrug)})</span>
                ${
                  f.fdaQuote.splSetId
                    ? `<a href="https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(f.fdaQuote.splSetId)}" target="_blank" rel="noopener noreferrer">DailyMed SPL ↗</a>`
                    : ''
                }
              </div>
              <div>"${escapeHtml(f.fdaQuote.snippet)}"</div>
            </div>`
          : '';

        return `
          <article class="finding-card" data-finding-id="${escapeHtml(f.id)}">
            <div class="finding-head">
              <h3 class="finding-title">${escapeHtml(f.title)}</h3>
              <div class="finding-pills">
                ${sevPill}
                <span class="pill pill-muted">${escapeHtml(f.category)}</span>
              </div>
            </div>
            <div class="finding-grid">
              <div class="finding-row"><strong>Mechanism:</strong> ${escapeHtml(f.mechanism)}</div>
              <div class="finding-row"><strong>Clinical Risk:</strong> ${escapeHtml(f.clinicalEffect)}</div>
              <div class="finding-row"><strong>Recommended Action:</strong> ${escapeHtml(f.action)}</div>
            </div>
            ${fdaQuoteHtml}
            <div class="finding-footer">
              <span>Source: ${escapeHtml(f.citation)}</span>
              <span>${(f.evidenceSources || []).map((s) => `<span class="pill pill-muted">${escapeHtml(s)}</span>`).join(' ')}</span>
            </div>
          </article>`;
      })
      .join('');
  }

  // Population alerts (Senior 65+ AGS Beers, Pregnancy, Youth)
  const popEl = document.getElementById('populationAlertsContainer');
  if (analysis.populationAlerts.length > 0) {
    popEl.innerHTML = analysis.populationAlerts
      .map(
        (pa) => `
          <div class="finding-card" style="margin-top:8px;">
            <div class="finding-head">
              <h3 class="finding-title">${escapeHtml(pa.drugName)} — ${escapeHtml(pa.group)}</h3>
              <span class="pill pill-${pa.severity === 'major' ? 'major' : 'moderate'}">${escapeHtml(pa.group)}</span>
            </div>
            <p class="mono-body">${escapeHtml(pa.message)}</p>
          </div>`
      )
      .join('');
  } else {
    popEl.innerHTML = '';
  }

  // 6. Readability Meter + Plain-Language Monographs
  document.getElementById('readabilityContainer').innerHTML = renderReadabilityMeter(analysis.readability);

  const monoEl = document.getElementById('monographsContainer');
  if (analysis.uniqueItems.length === 0) {
    monoEl.innerHTML = `<div class="chart-empty">No active medications selected.</div>`;
  } else {
    monoEl.innerHTML = analysis.uniqueItems
      .map((item) => {
        const live = state.liveDataMap[item.id] || {};
        const plainText =
          item.catalog?.plainSummary?.[state.lang] ||
          (state.lang === 'es' && live.medlinePlus?.lang === 'es' ? live.medlinePlus.summary : '') ||
          live.medlinePlus?.summary ||
          item.catalog?.plainSummary?.en ||
          live.fdaLabel?.indications?.slice(0, 260) ||
          'Verified through NIH RxNorm / OpenFDA. Review the official package insert link below.';

        const boxedText = item.catalog?.boxedSummary || (live.fdaLabel?.boxedWarning ? live.fdaLabel.boxedWarning.slice(0, 220) + '…' : '');
        const rxLink = item.rxcui ? `https://medlineplus.gov/druginformation.html` : null;
        const mpUrl = live.medlinePlus?.url || rxLink;
        const dmUrl = live.fdaLabel?.dailymedUrl || null;

        return `
          <article class="monograph-item">
            <div class="mono-head">
              <span class="mono-name">${escapeHtml(item.displayName)}</span>
              <div style="display:flex;gap:5px;flex-wrap:wrap;">
                ${item.rxcui ? `<span class="pill pill-muted">RxCUI ${escapeHtml(item.rxcui)}</span>` : ''}
                ${item.atc ? `<span class="pill pill-info">ATC ${escapeHtml(item.atc)}</span>` : ''}
                ${boxedText ? `<span class="pill pill-major">FDA Boxed Warning</span>` : ''}
              </div>
            </div>
            <div class="mono-meta">
              <span class="pill pill-muted">${escapeHtml(item.atcGroup)}</span>
              ${item.catalog?.maxDailyDose ? `<span class="pill pill-clear">Dose: ${escapeHtml(item.catalog.maxDailyDose)}</span>` : ''}
            </div>
            <p class="mono-body">${escapeHtml(plainText)}</p>
            ${
              boxedText
                ? `<div class="fda-quote-box"><div class="fda-quote-head"><span>FDA Boxed Warning Summary</span></div><div>${escapeHtml(boxedText)}</div></div>`
                : ''
            }
            <div class="mono-links">
              ${mpUrl ? `<a href="${escapeHtml(mpUrl)}" target="_blank" rel="noopener noreferrer">NIH MedlinePlus Guide ↗</a>` : ''}
              ${dmUrl ? `<a href="${escapeHtml(dmUrl)}" target="_blank" rel="noopener noreferrer">Official FDA DailyMed SPL ↗</a>` : ''}
            </div>
          </article>`;
      })
      .join('');
  }

  // 7. Live FDA Drug Recalls
  const allRecalls = [];
  for (const item of analysis.uniqueItems) {
    const recs = state.liveDataMap[item.id]?.recalls || [];
    for (const r of recs) {
      allRecalls.push({ drug: item.displayName, ...r });
    }
  }
  const recallPill = document.getElementById('recallCountPill');
  recallPill.textContent = `${allRecalls.length} ${allRecalls.length === 1 ? 'notice' : 'notices'}`;
  recallPill.className = `pill ${allRecalls.length > 0 ? 'pill-moderate' : 'pill-clear'}`;

  const recallsEl = document.getElementById('recallsContainer');
  if (allRecalls.length === 0) {
    recallsEl.innerHTML = `<div class="chart-empty">No recent FDA enforcement recall notices returned for current active medications.</div>`;
  } else {
    recallsEl.innerHTML = allRecalls
      .slice(0, 6)
      .map(
        (r) => `
          <div class="recall-row">
            <div class="mono-head">
              <strong>${escapeHtml(r.drug)} · ${escapeHtml(r.recallNumber)}</strong>
              <div style="display:flex;gap:5px;">
                <span class="pill ${r.classification === 'Class I' ? 'pill-major' : 'pill-moderate'}">${escapeHtml(r.classification)}</span>
                <span class="pill pill-muted">${escapeHtml(r.status)} · ${escapeHtml(r.date || 'N/A')}</span>
              </div>
            </div>
            <div style="margin-top:5px;color:var(--ink-secondary);">${escapeHtml(r.reason)}</div>
          </div>`
      )
      .join('');
  }

  // 8. Render 24h Conflict-Free Schedule Tab
  renderSchedule(analysis);

  // 9. Render Printable Care Card Tab
  renderCareCard(analysis);
}

function renderSchedule(analysis) {
  const slots = analysis.schedule.slots;
  const totalDoses = slots.reduce((s, slot) => s + slot.items.length, 0);
  const takenCount = slots.reduce(
    (s, slot) =>
      s + slot.items.filter((it) => Boolean(state.takenToday[`${slot.id}:${it.id}`])).length,
    0
  );
  const pct = totalDoses > 0 ? Math.round((takenCount / totalDoses) * 100) : 0;

  document.getElementById('adherenceBar').innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
      <span class="section-mini-label">${escapeHtml(t(state.lang, 'adherenceLabel'))}</span>
      <span class="pill ${pct === 100 && totalDoses > 0 ? 'pill-clear' : 'pill-info'}">${takenCount} / ${totalDoses} (${pct}%)</span>
      <span class="meta-muted">Stored locally on device · zero cloud tracking</span>
    </div>
    <div style="min-width:180px;flex:0 1 240px;">
      <div class="meter-track"><div class="meter-fill meter-plain" style="width:${pct}%"></div></div>
    </div>
  `;

  const resBox = document.getElementById('spacingResolutionsBox');
  if (analysis.schedule.spacingResolutions.length > 0) {
    resBox.innerHTML = analysis.schedule.spacingResolutions
      .map(
        (r) => `
          <div class="combo-notice" style="margin-top:0;margin-bottom:12px;border-color:var(--clear-border);background:var(--clear-bg);">
            <span class="pill pill-clear">Auto-Spaced</span>
            <strong>${escapeHtml(r.drug)}</strong>
            <span>${escapeHtml(r.reason)}</span>
          </div>`
      )
      .join('');
  } else {
    resBox.innerHTML = '';
  }

  const grid = document.getElementById('scheduleGrid');
  grid.innerHTML = slots
    .map((slot) => {
      const rows =
        slot.items.length === 0
          ? `<div class="meta-muted" style="font-size:0.8rem;">No scheduled doses</div>`
          : slot.items
              .map((it) => {
                const key = `${slot.id}:${it.id}`;
                const checked = Boolean(state.takenToday[key]);
                return `
                  <div class="slot-dose-row ${checked ? 'taken' : ''}">
                    <label class="dose-check">
                      <input type="checkbox" data-dose-key="${escapeHtml(key)}" ${checked ? 'checked' : ''} />
                      <span>${escapeHtml(it.displayName)}</span>
                    </label>
                    <span class="pill pill-muted">${escapeHtml(it.foodTag)}</span>
                  </div>`;
              })
              .join('');

      return `
        <article class="slot-card">
          <div class="slot-head">
            <span class="slot-time">${escapeHtml(t(state.lang, slot.labelKey))}</span>
            <span class="pill pill-muted">${slot.items.length}</span>
          </div>
          <div class="meta-muted" style="font-size:0.76rem;">${escapeHtml(slot.foodNote)}</div>
          ${rows}
        </article>`;
    })
    .join('');

  grid.querySelectorAll('input[data-dose-key]').forEach((cb) => {
    cb.addEventListener('change', () => {
      state.takenToday[cb.getAttribute('data-dose-key')] = cb.checked;
      saveLocalState();
      renderSchedule(state.lastAnalysis);
    });
  });
}

function renderCareCard(analysis) {
  const sheet = document.getElementById('careCardSheet');
  const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const rows = analysis.uniqueItems
    .map(
      (u) => `
        <tr>
          <td><strong>${escapeHtml(u.displayName)}</strong></td>
          <td style="font-family:var(--font-mono);">${escapeHtml(u.rxcui || '—')} / ${escapeHtml(u.atc || '—')}</td>
          <td>${escapeHtml(u.atcGroup)}</td>
          <td>${escapeHtml(u.catalog?.maxDailyDose || 'Per prescription label')}</td>
        </tr>`
    )
    .join('');

  const alertsHtml =
    analysis.findings.length === 0
      ? '<p>No major drug-drug or duplicate-therapy interactions flagged.</p>'
      : analysis.findings
          .map(
            (f) => `
              <li>
                <strong>[${escapeHtml(f.severity.toUpperCase())}] ${escapeHtml(f.title)}:</strong>
                ${escapeHtml(f.action)} <em>(${escapeHtml(f.citation)})</em>
              </li>`
          )
          .join('');

  const schedHtml = analysis.schedule.slots
    .filter((s) => s.items.length > 0)
    .map(
      (s) => `
        <tr>
          <td><strong>${escapeHtml(t(state.lang, s.labelKey))}</strong></td>
          <td>${s.items.map((i) => `${escapeHtml(i.displayName)} (${escapeHtml(i.foodTag)})`).join('; ')}</td>
        </tr>`
    )
    .join('');

  sheet.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:1px solid var(--border-strong);padding-bottom:12px;flex-wrap:wrap;">
      <div>
        <h2 style="margin:0;font-size:1.3rem;">MedVerity · Patient Medication Safety Card</h2>
        <div class="meta-muted">Verified with NIH RxNorm, WHO ATC, OpenFDA SPL, &amp; MedlinePlus · ${escapeHtml(nowStr)}</div>
      </div>
      <div class="pill pill-info">Profile: ${escapeHtml(state.patientAgeGroup)}</div>
    </div>

    <h3 style="margin:16px 0 6px;font-size:0.96rem;">1. Active Medication List (${analysis.uniqueItems.length})</h3>
    <table class="care-table">
      <thead>
        <tr>
          <th>Medication</th>
          <th>RxCUI / ATC</th>
          <th>Therapeutic Class</th>
          <th>Reference Safety Ceiling</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="4">No medications entered.</td></tr>'}</tbody>
    </table>

    <h3 style="margin:16px 0 6px;font-size:0.96rem;">2. Priority Questions to Review With Doctor / Pharmacist (${analysis.findings.length})</h3>
    <ul style="margin:6px 0 0 18px;padding:0;line-height:1.55;">${alertsHtml}</ul>

    <h3 style="margin:16px 0 6px;font-size:0.96rem;">3. Conflict-Free Daily Schedule</h3>
    <table class="care-table">
      <thead><tr><th>Time Slot</th><th>Scheduled Medications</th></tr></thead>
      <tbody>${schedHtml || '<tr><td colspan="2">No daily doses scheduled.</td></tr>'}</tbody>
    </table>

    <p style="margin-top:16px;font-size:0.78rem;color:var(--ink-muted);">
      Generated locally on patient device (zero cloud PHI stored). Educational clinical-evidence aid only — confirm all dosing and therapy changes with a licensed physician or pharmacist.
    </p>
  `;
}

function renderMythsLibrary() {
  const grid = document.getElementById('mythLibraryGrid');
  if (!grid) return;
  grid.innerHTML = MYTH_CHECKS.map((m) => {
    const pillCls = m.verdict === 'false' ? 'pill-false' : 'pill-misleading';
    return `
      <article class="myth-card">
        <div class="finding-head">
          <span class="pill ${pillCls}">${escapeHtml(m.verdictLabel)}</span>
          <span class="pill pill-muted">${escapeHtml(m.category)}</span>
        </div>
        <h3 class="myth-claim">"${escapeHtml(m.claim)}"</h3>
        <p class="myth-fact">${escapeHtml(m.shortFact)}</p>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:4px;">
          <a href="${escapeHtml(m.sourceUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:0.77rem;font-weight:600;">${escapeHtml(m.sourceName)} ↗</a>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm" data-inspect-myth="${escapeHtml(m.id)}">Read Evidence</button>
            ${
              m.detectedDrugs.length > 0
                ? `<button type="button" class="btn btn-primary btn-sm" data-load-myth-drugs="${escapeHtml(m.detectedDrugs.join(','))}">Test in Verifier</button>`
                : ''
            }
          </div>
        </div>
      </article>`;
  }).join('');

  grid.querySelectorAll('[data-inspect-myth]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = MYTH_CHECKS.find((x) => x.id === btn.getAttribute('data-inspect-myth'));
      if (m) {
        document.getElementById('mythInput').value = m.claim;
        renderMythResult({ mode: 'curated_myth', ...m });
        document.getElementById('mythResultContainer').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  });

  grid.querySelectorAll('[data-load-myth-drugs]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const drugs = btn.getAttribute('data-load-myth-drugs').split(',').filter(Boolean);
      if (drugs.length > 0) {
        state.regimen = drugs;
        state.activePresetId = null;
        saveLocalState();
        switchTab('verify');
        runLiveVerification();
        showToast(`Loaded ${drugs.join(' + ')} into Safety Verifier`);
      }
    });
  });
}

function renderMythResult(result) {
  state.mythResult = result;
  const box = document.getElementById('mythResultContainer');
  if (!result) {
    box.innerHTML = '';
    return;
  }

  const pillCls =
    result.verdict === 'false'
      ? 'pill-false'
      : result.verdict === 'misleading' || result.verdict === 'caution'
      ? 'pill-misleading'
      : 'pill-info';

  box.innerHTML = `
    <div class="myth-result-card">
      <div class="finding-head">
        <div>
          <span class="pill ${pillCls}">${escapeHtml(result.verdictLabel)}</span>
          <span class="pill pill-muted" style="margin-left:6px;">${escapeHtml(result.category)}</span>
        </div>
        <a href="${escapeHtml(result.sourceUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:0.8rem;font-weight:700;">Primary Source: ${escapeHtml(result.sourceName)} ↗</a>
      </div>
      <h3 style="margin:10px 0 6px;font-size:0.98rem;">${escapeHtml(result.shortFact)}</h3>
      <p class="mono-body" style="margin-top:4px;">${escapeHtml(result.explanation)}</p>
      ${
        result.detectedDrugs?.length > 0
          ? `<div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" id="loadMythIntoVerifierBtn">Load ${escapeHtml(result.detectedDrugs.join(' + '))} Into Verifier</button>
             </div>`
          : ''
      }
    </div>`;

  document.getElementById('loadMythIntoVerifierBtn')?.addEventListener('click', () => {
    state.regimen = [...result.detectedDrugs];
    state.activePresetId = null;
    saveLocalState();
    switchTab('verify');
    runLiveVerification();
  });
}

async function runLiveVerification() {
  state.isChecking = true;
  setApiStatusUi('checking', t(state.lang, 'statusChecking'));
  renderAll();

  const initialAnalysis = analyzeRegimen(state.regimen, {
    patientAgeGroup: state.patientAgeGroup,
    liveDataMap: state.liveDataMap,
    lang: state.lang,
  });

  try {
    const { liveDataMap, telemetry } = await enrichRegimenLive(initialAnalysis.uniqueItems, state.lang);
    state.liveDataMap = { ...state.liveDataMap, ...liveDataMap };
    state.telemetry = telemetry;

    // Fetch live FDA FAERS co-administration signal for the top drug pair
    const updatedAnalysis = analyzeRegimen(state.regimen, {
      patientAgeGroup: state.patientAgeGroup,
      liveDataMap: state.liveDataMap,
      lang: state.lang,
    });
    if (updatedAnalysis.topFaersPair) {
      const faersRes = await fetchOpenFdaFaersPair(
        updatedAnalysis.topFaersPair[0],
        updatedAnalysis.topFaersPair[1]
      );
      state.faersData = faersRes.data;
      if ((faersRes.status === 'live' || faersRes.status === 'cached') && faersRes.data) {
        if (!state.telemetry.sourcesActive.includes('OpenFDA FAERS')) {
          state.telemetry.sourcesActive.push('OpenFDA FAERS');
        }
      }
    } else {
      state.faersData = null;
    }

    state.isChecking = false;
    if (state.telemetry.sourcesActive.length > 0) {
      setApiStatusUi('live', `${t(state.lang, 'statusLive')} · ${state.telemetry.sourcesActive.length} Gov APIs`);
    } else {
      setApiStatusUi('offline', `${t(state.lang, 'statusOffline')} · Verified Matrix`);
    }
    renderAll();
  } catch {
    state.isChecking = false;
    setApiStatusUi('offline', `${t(state.lang, 'statusOffline')} · Fallback Active`);
    renderAll();
  }
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.getAttribute('data-tab') === tabId));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `tab-${tabId}`);
  });
}

function setupAutocomplete() {
  const input = document.getElementById('drugInput');
  const list = document.getElementById('drugAutocomplete');
  if (!input || !list) return;

  const suggestions = [
    ...Object.entries(MULTI_INGREDIENT_PRODUCTS).map(([k, v]) => ({
      term: v.displayName,
      sub: `Combo: ${v.ingredients.join(' + ')}`,
      search: `${k} ${v.displayName} ${v.ingredients.join(' ')}`.toLowerCase(),
    })),
    ...DRUG_CATALOG.map((d) => ({
      term: d.displayName,
      value: d.generic,
      sub: `${d.brands.slice(0, 2).join(', ') || d.therapeuticClass} · ${d.atc}`,
      search: `${d.generic} ${d.displayName} ${d.brands.join(' ')} ${d.therapeuticClass}`.toLowerCase(),
    })),
  ];

  const closeList = () => list.classList.remove('open');

  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    if (!q) {
      closeList();
      return;
    }
    const matches = suggestions.filter((s) => s.search.includes(q)).slice(0, 7);
    if (matches.length === 0) {
      closeList();
      return;
    }
    list.innerHTML = matches
      .map(
        (m) => `
          <button type="button" class="ac-item" role="option" data-pick="${escapeHtml(m.value || m.term)}">
            <span class="ac-main">${escapeHtml(m.term)}</span>
            <span class="ac-sub">${escapeHtml(m.sub)}</span>
          </button>`
      )
      .join('');
    list.classList.add('open');

    list.querySelectorAll('.ac-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        addMedication(btn.getAttribute('data-pick'));
        input.value = '';
        closeList();
      });
    });
  });

  document.addEventListener('click', (e) => {
    if (!input.contains(e.target) && !list.contains(e.target)) closeList();
  });
}

function addMedication(rawTerm) {
  const clean = String(rawTerm || '').trim();
  if (!clean) return;
  if (state.regimen.some((x) => x.toLowerCase() === clean.toLowerCase())) {
    showToast(`${clean} is already in your regimen`);
    return;
  }
  state.regimen.push(clean);
  state.activePresetId = null;
  saveLocalState();
  runLiveVerification();
}

function toggleSpeechReadAloud() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    showToast('Speech synthesis unavailable in this browser');
    return;
  }
  if (state.isSpeaking) {
    window.speechSynthesis.cancel();
    state.isSpeaking = false;
    applyAccessibilityAndI18n();
    return;
  }

  const a = state.lastAnalysis;
  if (!a) return;
  const lines = [];
  lines.push(`MedVerity summary for ${a.counts.items} active items.`);
  if (a.findings.length === 0) {
    lines.push(t(state.lang, 'noInteractions'));
  } else {
    lines.push(`${a.counts.major} major and ${a.counts.moderate} moderate clinical findings detected.`);
    for (const f of a.findings.slice(0, 4)) {
      lines.push(`${f.severity} alert: ${f.title}. ${f.action}`);
    }
  }

  const utter = new SpeechSynthesisUtterance(lines.join(' '));
  const langCodes = { en: 'en-US', es: 'es-ES', de: 'de-DE', fr: 'fr-FR' };
  utter.lang = langCodes[state.lang] || 'en-US';
  utter.rate = 0.96;
  utter.onend = () => {
    state.isSpeaking = false;
    applyAccessibilityAndI18n();
  };
  utter.onerror = () => {
    state.isSpeaking = false;
    applyAccessibilityAndI18n();
  };

  state.isSpeaking = true;
  applyAccessibilityAndI18n();
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utter);
}

function bindEvents() {
  // Navigation tabs
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
  });

  // Language switcher
  document.getElementById('langSelect')?.addEventListener('change', (e) => {
    state.lang = e.target.value;
    saveLocalState();
    applyAccessibilityAndI18n();
    runLiveVerification();
  });

  // Accessibility toggles
  document.getElementById('contrastBtn')?.addEventListener('click', () => {
    state.highContrast = !state.highContrast;
    saveLocalState();
    applyAccessibilityAndI18n();
  });

  document.getElementById('largeTextBtn')?.addEventListener('click', () => {
    state.largeText = !state.largeText;
    saveLocalState();
    applyAccessibilityAndI18n();
  });

  document.getElementById('readAloudBtn')?.addEventListener('click', toggleSpeechReadAloud);

  // Add medication form
  document.getElementById('addDrugForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = document.getElementById('drugInput');
    if (inp && inp.value.trim()) {
      addMedication(inp.value);
      inp.value = '';
      document.getElementById('drugAutocomplete')?.classList.remove('open');
    }
  });

  // Remove chip delegation
  document.getElementById('activeMedChips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-idx]');
    if (!btn) return;
    const idx = Number(btn.getAttribute('data-remove-idx'));
    state.regimen.splice(idx, 1);
    state.activePresetId = null;
    saveLocalState();
    runLiveVerification();
  });

  // Clinical presets delegation
  document.getElementById('presetGrid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    const preset = CLINICAL_PRESETS.find((p) => p.id === btn.getAttribute('data-preset'));
    if (!preset) return;
    state.regimen = [...preset.drugs];
    state.patientAgeGroup = preset.patientAgeGroup;
    state.activePresetId = preset.id;
    state.faersData = null;
    saveLocalState();
    applyAccessibilityAndI18n();
    runLiveVerification();
    showToast(`Loaded case: ${preset.label}`);
  });

  // Patient group selector
  document.querySelectorAll('.seg-btn[data-age]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.patientAgeGroup = btn.getAttribute('data-age');
      saveLocalState();
      applyAccessibilityAndI18n();
      renderAll();
    });
  });

  // Verify live & Clear buttons
  document.getElementById('verifyLiveBtn')?.addEventListener('click', () => {
    runLiveVerification();
    showToast('Refreshing live NIH & OpenFDA evidence...');
  });

  document.getElementById('clearRegimenBtn')?.addEventListener('click', () => {
    state.regimen = [];
    state.activePresetId = null;
    state.faersData = null;
    saveLocalState();
    renderAll();
  });

  // Myth checker form
  document.getElementById('mythForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = document.getElementById('mythInput');
    const result = analyzeMythClaim(inp?.value || '', state.liveDataMap);
    renderMythResult(result);
  });

  // Adherence reset
  document.getElementById('resetAdherenceBtn')?.addEventListener('click', () => {
    state.takenToday = {};
    saveLocalState();
    renderSchedule(state.lastAnalysis);
    showToast('Cleared today’s check-offs');
  });

  // Care card actions
  document.getElementById('printCardBtn')?.addEventListener('click', () => window.print());

  document.getElementById('copyShareBtn')?.addEventListener('click', async () => {
    const hash = `#meds=${state.regimen.map(encodeURIComponent).join(',')}&age=${encodeURIComponent(state.patientAgeGroup)}`;
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Shareable non-PII regimen link copied');
    } catch {
      window.location.hash = hash;
      showToast('Updated URL hash for sharing');
    }
  });

  document.getElementById('exportJsonBtn')?.addEventListener('click', () => {
    const data = {
      exportedAt: new Date().toISOString(),
      tool: 'MedVerity v1.0',
      patientGroup: state.patientAgeGroup,
      regimen: state.regimen,
      findings: state.lastAnalysis?.findings || [],
      schedule: state.lastAnalysis?.schedule || {},
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `medverity-safety-card-${todayKey()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Exported JSON safety summary');
  });
}

function init() {
  loadLocalState();
  applyAccessibilityAndI18n();
  setupAutocomplete();
  bindEvents();
  renderMythsLibrary();
  switchTab(state.activeTab);
  renderAll();
  runLiveVerification();

  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
