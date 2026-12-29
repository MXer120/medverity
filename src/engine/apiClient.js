/**
 * Live Public Government Biomedical API Client ($0.00 cost, zero API keys, full CORS)
 * Integrates 4 authoritative US Federal health data sources directly from the browser or Node:
 *  1. NIH RxNorm REST API (rxnav.nlm.nih.gov) — Canonical RxCUI & spell-tolerant normalization
 *  2. NIH RxClass REST API (rxnav.nlm.nih.gov) — WHO ATC pharmacological classification
 *  3. OpenFDA Drug API (api.fda.gov) — Official FDA SPL Package Inserts, FAERS co-reports, & Recalls
 *  4. NIH MedlinePlus Connect (connect.medlineplus.gov) — Multilingual (EN/ES) plain-language guides
 */

const CACHE_PREFIX = 'medverity_api_v1:';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const DEFAULT_TIMEOUT_MS = 7500;
const memoryCache = new Map();

function hasStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

function readCache(key) {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem && now - mem.ts < CACHE_TTL_MS) {
    return { hit: true, value: mem.value };
  }
  if (hasStorage()) {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && now - parsed.ts < CACHE_TTL_MS) {
          memoryCache.set(key, parsed);
          return { hit: true, value: parsed.value };
        }
      }
    } catch {
      // Ignore quota / storage read failures
    }
  }
  return { hit: false, value: null };
}

function writeCache(key, value) {
  const entry = { ts: Date.now(), value };
  memoryCache.set(key, entry);
  if (hasStorage()) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
    } catch {
      // Ignore localStorage quota exceeded cleanly
    }
  }
}

async function fetchJsonWithTimeout(url, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch unavailable');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetchImpl(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    return { data, latencyMs: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

function formatFdaDate(raw) {
  const s = String(raw || '');
  if (s.length === 8) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  return s || null;
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 1. NIH RxNorm lookup (exact -> approximate typo-tolerant fallback -> related generic/brand)
 */
export async function fetchRxNorm(term, fetchImpl = globalThis.fetch) {
  const clean = String(term || '').trim().toLowerCase();
  if (!clean) return { status: 'skipped', data: null };

  const cacheKey = `rxnorm:${clean}`;
  const cached = readCache(cacheKey);
  if (cached.hit) return { status: 'cached', data: cached.value };

  try {
    let rxcui = null;
    let resolvedName = clean;

    const exactUrl = `https://rxnav.nlm.nih.gov/REST/rxcui.json?name=${encodeURIComponent(clean)}`;
    const exactRes = await fetchJsonWithTimeout(exactUrl, fetchImpl);
    const ids = exactRes.data?.idGroup?.rxnormId || [];
    if (ids.length > 0) {
      rxcui = String(ids[0]);
    } else {
      const approxUrl = `https://rxnav.nlm.nih.gov/REST/approximateTerm.json?term=${encodeURIComponent(clean)}&maxEntries=4`;
      const approxRes = await fetchJsonWithTimeout(approxUrl, fetchImpl);
      const candidates = approxRes.data?.approximateGroup?.candidate || [];
      const best = candidates.find((c) => c.source === 'RXNORM') || candidates[0];
      if (best?.rxcui) {
        rxcui = String(best.rxcui);
        if (best.name) resolvedName = best.name;
      }
    }

    let brands = [];
    let genericName = resolvedName;
    if (rxcui) {
      try {
        const relUrl = `https://rxnav.nlm.nih.gov/REST/rxcui/${encodeURIComponent(rxcui)}/related.json?tty=IN+BN`;
        const relRes = await fetchJsonWithTimeout(relUrl, fetchImpl);
        const groups = relRes.data?.relatedGroup?.conceptGroup || [];
        for (const g of groups) {
          if (g.tty === 'IN' && g.conceptProperties?.length) {
            genericName = g.conceptProperties[0].name;
          }
          if (g.tty === 'BN' && g.conceptProperties?.length) {
            brands = g.conceptProperties.slice(0, 5).map((p) => p.name);
          }
        }
      } catch {
        // Non-fatal: keep base rxcui
      }
    }

    const result = {
      rxcui,
      genericName: genericName.toLowerCase(),
      displayName: genericName.charAt(0).toUpperCase() + genericName.slice(1),
      brands,
    };
    writeCache(cacheKey, result);
    return { status: 'live', data: result, latencyMs: exactRes.latencyMs };
  } catch (err) {
    return { status: 'offline', data: null, error: err?.message || 'RxNorm unreachable' };
  }
}

/**
 * 2. NIH RxClass WHO ATC lookup by RxCUI
 */
export async function fetchRxClass(rxcui, fetchImpl = globalThis.fetch) {
  if (!rxcui) return { status: 'skipped', data: null };
  const cacheKey = `rxclass:${rxcui}`;
  const cached = readCache(cacheKey);
  if (cached.hit) return { status: 'cached', data: cached.value };

  try {
    const url = `https://rxnav.nlm.nih.gov/REST/rxclass/class/byRxcui.json?rxcui=${encodeURIComponent(rxcui)}&relaSource=ATC`;
    const res = await fetchJsonWithTimeout(url, fetchImpl);
    const list = res.data?.rxclassDrugInfoList?.rxclassDrugInfo || [];
    const first = list[0]?.rxclassMinConceptItem;
    const result = first
      ? { atc: first.classId, className: first.className }
      : null;
    writeCache(cacheKey, result);
    return { status: 'live', data: result, latencyMs: res.latencyMs };
  } catch (err) {
    return { status: 'offline', data: null, error: err?.message || 'RxClass unreachable' };
  }
}

/**
 * 3. OpenFDA Official Structured Product Label (SPL)
 */
export async function fetchOpenFdaLabel(genericName, fetchImpl = globalThis.fetch) {
  const clean = String(genericName || '').trim().toLowerCase();
  if (!clean) return { status: 'skipped', data: null };

  const cacheKey = `fdalabel:${clean}`;
  const cached = readCache(cacheKey);
  if (cached.hit) return { status: 'cached', data: cached.value };

  const firstField = (arr) => (Array.isArray(arr) && arr.length ? String(arr[0]) : '');
  const queries = [
    `openfda.generic_name:"${clean.toUpperCase()}"`,
    `openfda.substance_name:"${clean.toUpperCase()}"`,
    `openfda.brand_name:"${clean.toUpperCase()}"`,
  ];

  for (const q of queries) {
    try {
      const url = `https://api.fda.gov/drug/label.json?search=${encodeURIComponent(q)}&limit=1`;
      const res = await fetchJsonWithTimeout(url, fetchImpl);
      const item = res.data?.results?.[0];
      if (!item) continue;

      const parsed = {
        setId: item.set_id || item.openfda?.spl_set_id?.[0] || null,
        effectiveDate: formatFdaDate(item.effective_time),
        brandName: item.openfda?.brand_name?.[0] || null,
        genericName: item.openfda?.generic_name?.[0] || clean,
        manufacturer: item.openfda?.manufacturer_name?.[0] || null,
        boxedWarning: firstField(item.boxed_warning),
        contraindications: firstField(item.contraindications) || firstField(item.do_not_use),
        drugInteractions: firstField(item.drug_interactions) || firstField(item.ask_doctor_or_pharmacist),
        warnings: firstField(item.warnings_and_cautions) || firstField(item.warnings),
        dosage: firstField(item.dosage_and_administration),
        indications: firstField(item.indications_and_usage) || firstField(item.purpose),
        patientInfo: firstField(item.information_for_patients) || firstField(item.spl_medguide),
        dailymedUrl:
          item.set_id || item.openfda?.spl_set_id?.[0]
            ? `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${item.set_id || item.openfda?.spl_set_id?.[0]}`
            : null,
      };
      writeCache(cacheKey, parsed);
      return { status: 'live', data: parsed, latencyMs: res.latencyMs };
    } catch {
      // Try next query variant
    }
  }

  return { status: 'offline', data: null };
}

/**
 * 4. OpenFDA FAERS Live Co-Administration Adverse Event Signal
 * Explicitly surfaces real-world FDA spontaneous adverse event co-reports when Drug A + Drug B appear together.
 */
export async function fetchOpenFdaFaersPair(drugA, drugB, fetchImpl = globalThis.fetch) {
  const a = String(drugA || '').trim().toUpperCase();
  const b = String(drugB || '').trim().toUpperCase();
  if (!a || !b || a === b) return { status: 'skipped', data: null };

  const pairSorted = [a, b].sort();
  const cacheKey = `faers:${pairSorted[0]}||${pairSorted[1]}`;
  const cached = readCache(cacheKey);
  if (cached.hit) return { status: 'cached', data: cached.value };

  try {
    const search = `patient.drug.openfda.generic_name:"${pairSorted[0]}"+AND+patient.drug.openfda.generic_name:"${pairSorted[1]}"`;
    const url = `https://api.fda.gov/drug/event.json?search=${search}&count=patient.reaction.reactionmeddrapt.exact&limit=6`;
    const res = await fetchJsonWithTimeout(url, fetchImpl);
    const reactions = (res.data?.results || []).map((r) => ({
      term: r.term,
      count: Number(r.count || 0),
    }));
    const result = {
      pair: pairSorted,
      lastUpdated: res.data?.meta?.last_updated || null,
      reactions,
      totalTopReports: reactions.reduce((s, r) => s + r.count, 0),
      disclaimer: 'Spontaneous FDA FAERS co-reports signal clinical patterns, not proven causal incidence rates.',
    };
    writeCache(cacheKey, result);
    return { status: 'live', data: result, latencyMs: res.latencyMs };
  } catch (err) {
    return { status: 'offline', data: null, error: err?.message || 'FAERS unavailable' };
  }
}

/**
 * 5. OpenFDA Drug Recall & Enforcement Alerts
 */
export async function fetchOpenFdaRecalls(genericName, fetchImpl = globalThis.fetch) {
  const clean = String(genericName || '').trim().toLowerCase();
  if (!clean) return { status: 'skipped', data: [] };

  const cacheKey = `recalls:${clean}`;
  const cached = readCache(cacheKey);
  if (cached.hit) return { status: 'cached', data: cached.value };

  try {
    const url = `https://api.fda.gov/drug/enforcement.json?search=${encodeURIComponent(
      `openfda.generic_name:"${clean.toUpperCase()}"`
    )}&limit=2`;
    const res = await fetchJsonWithTimeout(url, fetchImpl);
    const items = (res.data?.results || []).map((r) => ({
      recallNumber: r.recall_number || 'FDA Notice',
      classification: r.classification || 'Class II',
      status: r.status || 'Reported',
      firm: r.recalling_firm || 'Manufacturer',
      date: formatFdaDate(r.recall_initiation_date),
      reason: r.reason_for_recall || 'Quality / labeling notice',
      product: r.product_description || clean,
    }));
    writeCache(cacheKey, items);
    return { status: 'live', data: items, latencyMs: res.latencyMs };
  } catch {
    return { status: 'offline', data: [] };
  }
}

/**
 * 6. NIH MedlinePlus Connect Multilingual Plain-Language Patient Education (EN & ES)
 */
export async function fetchMedlinePlus(rxcui, lang = 'en', fetchImpl = globalThis.fetch) {
  if (!rxcui) return { status: 'skipped', data: null };
  const mpLang = lang === 'es' ? 'es' : 'en';
  const cacheKey = `medline:${rxcui}:${mpLang}`;
  const cached = readCache(cacheKey);
  if (cached.hit) return { status: 'cached', data: cached.value };

  try {
    const langParam = mpLang === 'es' ? '&informationRecipient.languageCode.c=es' : '';
    const url = `https://connect.medlineplus.gov/service?mainSearchCriteria.v.cs=2.16.840.1.113883.6.88&mainSearchCriteria.v.c=${encodeURIComponent(
      rxcui
    )}${langParam}&knowledgeResponseType=application/json`;
    const res = await fetchJsonWithTimeout(url, fetchImpl);
    const entries = res.data?.feed?.entry || [];
    const primary = entries[0];
    if (!primary) return { status: 'live', data: null };

    const result = {
      title: primary.title?._value || '',
      summary: stripHtml(primary.summary?._value || ''),
      url: primary.link?.[0]?.href || 'https://medlineplus.gov/druginformation.html',
      lang: mpLang,
      updated: primary.updated?._value || null,
    };
    writeCache(cacheKey, result);
    return { status: 'live', data: result, latencyMs: res.latencyMs };
  } catch (err) {
    return { status: 'offline', data: null, error: err?.message || 'MedlinePlus unreachable' };
  }
}

/**
 * Batch live enrichment for an active medication list.
 * Never blocks or throws — returns structured live/cached/offline telemetry cleanly.
 */
export async function enrichRegimenLive(uniqueItems, lang = 'en', fetchImpl = globalThis.fetch) {
  const liveDataMap = {};
  const telemetry = { live: 0, cached: 0, offline: 0, sourcesActive: new Set() };

  const countStatus = (res, sourceLabel) => {
    if (!res) return;
    if (res.status === 'live') {
      telemetry.live += 1;
      if (res.data) telemetry.sourcesActive.add(sourceLabel);
    } else if (res.status === 'cached') {
      telemetry.cached += 1;
      if (res.data) telemetry.sourcesActive.add(sourceLabel);
    } else if (res.status === 'offline') {
      telemetry.offline += 1;
    }
  };

  await Promise.all(
    uniqueItems.map(async (item) => {
      // Skip pure food/alcohol items for FDA prescription label APIs
      if (item.catalog?.route === 'Dietary') {
        liveDataMap[item.id] = { dietary: true };
        return;
      }

      const rxRes = item.rxcui
        ? { status: 'cached', data: { rxcui: item.rxcui, genericName: item.generic, displayName: item.displayName } }
        : await fetchRxNorm(item.inputLabel || item.generic, fetchImpl);
      countStatus(rxRes, 'NIH RxNorm');

      const rxcui = rxRes.data?.rxcui || item.rxcui || null;
      const queryGeneric = rxRes.data?.genericName || item.generic;

      const [classRes, labelRes, mpRes, recallRes] = await Promise.all([
        rxcui ? fetchRxClass(rxcui, fetchImpl) : Promise.resolve({ status: 'skipped', data: null }),
        fetchOpenFdaLabel(queryGeneric, fetchImpl),
        rxcui ? fetchMedlinePlus(rxcui, lang, fetchImpl) : Promise.resolve({ status: 'skipped', data: null }),
        fetchOpenFdaRecalls(queryGeneric, fetchImpl),
      ]);

      countStatus(classRes, 'WHO ATC / RxClass');
      countStatus(labelRes, 'OpenFDA SPL');
      countStatus(mpRes, 'NIH MedlinePlus');
      countStatus(recallRes, 'OpenFDA Recalls');

      liveDataMap[item.id] = {
        rxnorm: rxRes.data,
        rxclass: classRes.data,
        fdaLabel: labelRes.data,
        medlinePlus: mpRes.data,
        recalls: recallRes.data || [],
      };
    })
  );

  return {
    liveDataMap,
    telemetry: {
      live: telemetry.live,
      cached: telemetry.cached,
      offline: telemetry.offline,
      sourcesActive: [...telemetry.sourcesActive],
    },
  };
}
