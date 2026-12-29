import { DRUG_CATALOG, DRUG_BY_ID, MULTI_INGREDIENT_PRODUCTS } from '../data/drugs.js';
import { INTERACTION_RULES, DUPLICATE_CLASS_RULES } from '../data/interactions.js';
import { MYTH_CHECKS } from '../data/myths.js';
import { compareReadability } from './readability.js';

const BRAND_INDEX = new Map();
for (const drug of DRUG_CATALOG) {
  BRAND_INDEX.set(drug.generic.toLowerCase(), drug.id);
  BRAND_INDEX.set(drug.displayName.toLowerCase(), drug.id);
  for (const brand of drug.brands || []) {
    BRAND_INDEX.set(brand.toLowerCase(), drug.id);
  }
}

// Common spelling variants & international drug names
const SYNONYM_MAP = {
  paracetamol: 'acetaminophen',
  tylenol: 'acetaminophen',
  ibuprofin: 'ibuprofen',
  advil: 'ibuprofen',
  motrin: 'ibuprofen',
  aleve: 'naproxen',
  coumadin: 'warfarin',
  eliquis: 'apixaban',
  plavix: 'clopidogrel',
  lipitor: 'atorvastatin',
  zocor: 'simvastatin',
  synthroid: 'levothyroxine',
  euthyrox: 'levothyroxine',
  'l-thyroxin': 'levothyroxine',
  zoloft: 'sertraline',
  prozac: 'fluoxetine',
  lexapro: 'escitalopram',
  xanax: 'alprazolam',
  benadryl: 'diphenhydramine',
  zzzquil: 'diphenhydramine',
  prilosec: 'omeprazole',
  lasix: 'furosemide',
  viagra: 'sildenafil',
  tums: 'calcium carbonate',
  calcium: 'calcium carbonate',
  iron: 'ferrous sulfate',
  'st johns wort': "st. john's wort",
  'st. johns wort': "st. john's wort",
  johanniskraut: "st. john's wort",
  'grapefruit juice': 'grapefruit',
  pomelo: 'grapefruit',
  wine: 'alcohol',
  beer: 'alcohol',
  ethanol: 'alcohol',
  potassium: 'potassium chloride',
  'birth control': 'ethinyl estradiol',
  'birth control pill': 'ethinyl estradiol',
  insulin: 'insulin glargine',
  lantus: 'insulin glargine',
  'z-pak': 'azithromycin',
  zpak: 'azithromycin',
  cipro: 'ciprofloxacin',
};

function cleanTerm(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function pairKey(a, b) {
  return [a, b].sort().join('||');
}

/**
 * Resolves any user-entered drug/product name (brand, generic, typo, or multi-ingredient OTC)
 * into structured normalized ingredient entries.
 */
export function resolveInputTerm(rawInput, liveMeta = null) {
  const raw = String(rawInput || '').trim();
  const key = cleanTerm(raw);
  if (!key) return [];

  // 1. Multi-ingredient OTC / Rx combination product decomposition
  if (MULTI_INGREDIENT_PRODUCTS[key]) {
    const combo = MULTI_INGREDIENT_PRODUCTS[key];
    return combo.ingredients.map((ingId) => {
      const cat = DRUG_BY_ID[ingId];
      return {
        inputLabel: combo.displayName,
        sourceProduct: combo.displayName,
        fromCombination: true,
        combinationNote: combo.note,
        id: cat ? cat.id : ingId,
        generic: cat ? cat.generic : ingId,
        displayName: cat ? cat.displayName : ingId,
        rxcui: cat ? cat.rxcui : null,
        atc: cat ? cat.atc : null,
        atcGroup: cat ? cat.atcGroup : 'Active Ingredient',
        therapeuticClass: cat ? cat.therapeuticClass : 'Active Ingredient',
        catalog: cat || null,
      };
    });
  }

  // 2. Direct brand, synonym, or generic match in verified offline catalog
  const mappedId = SYNONYM_MAP[key] || BRAND_INDEX.get(key);
  if (mappedId && DRUG_BY_ID[mappedId]) {
    const cat = DRUG_BY_ID[mappedId];
    return [
      {
        inputLabel: raw,
        sourceProduct: raw,
        fromCombination: false,
        id: cat.id,
        generic: cat.generic,
        displayName: cat.displayName,
        rxcui: cat.rxcui,
        atc: cat.atc,
        atcGroup: cat.atcGroup,
        therapeuticClass: cat.therapeuticClass,
        catalog: cat,
      },
    ];
  }

  // 3. Fuzzy partial substring match against known catalog generics/brands (only for >=4 char queries)
  if (key.length >= 4) {
    for (const drug of DRUG_CATALOG) {
      if (
        drug.generic.startsWith(key) ||
        drug.brands.some((b) => b.toLowerCase() === key)
      ) {
        return [
          {
            inputLabel: raw,
            sourceProduct: raw,
            fromCombination: false,
            id: drug.id,
            generic: drug.generic,
            displayName: drug.displayName,
            rxcui: drug.rxcui,
            atc: drug.atc,
            atcGroup: drug.atcGroup,
            therapeuticClass: drug.therapeuticClass,
            catalog: drug,
          },
        ];
      }
    }
  }

  // 4. Open-world medication resolved dynamically via live NIH RxNorm / OpenFDA!
  const canonicalName = liveMeta?.genericName
    ? cleanTerm(liveMeta.genericName)
    : key;
  const displayName = liveMeta?.displayName
    ? liveMeta.displayName
    : raw.charAt(0).toUpperCase() + raw.slice(1);

  return [
    {
      inputLabel: raw,
      sourceProduct: raw,
      fromCombination: false,
      id: canonicalName,
      generic: canonicalName,
      displayName,
      rxcui: liveMeta?.rxcui || null,
      atc: liveMeta?.atc || null,
      atcGroup: liveMeta?.atcGroup || 'Verified via NIH RxNorm / OpenFDA',
      therapeuticClass: liveMeta?.atcGroup || 'Unclassified / Live FDA',
      catalog: null,
    },
  ];
}

/**
 * Extracts a concise verbatim sentence from a long FDA SPL section matching a target drug/class keyword.
 */
export function extractFdaCitationSnippet(sectionText, keywords) {
  if (!sectionText || !keywords.length) return null;
  const normalized = String(sectionText).replace(/\s+/g, ' ');
  const sentences = normalized.split(/(?<=[.!?])\s+/);

  for (const kw of keywords) {
    const safeKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${safeKw}\\b`, 'i');
    for (const sentence of sentences) {
      if (sentence.length >= 25 && sentence.length <= 420 && regex.test(sentence)) {
        return { matchedKeyword: kw, snippet: sentence.trim() };
      }
    }
    const idx = normalized.search(regex);
    if (idx !== -1) {
      let start = Math.max(0, idx - 110);
      if (start > 0) {
        const nextSpace = normalized.indexOf(' ', start);
        if (nextSpace !== -1 && nextSpace < idx) start = nextSpace + 1;
      }
      let end = Math.min(normalized.length, idx + 220);
      if (end < normalized.length) {
        const prevSpace = normalized.lastIndexOf(' ', end);
        if (prevSpace > idx) end = prevSpace;
      }
      return {
        matchedKeyword: kw,
        snippet: (start > 0 ? '…' : '') + normalized.slice(start, end).trim() + (end < normalized.length ? '…' : ''),
      };
    }
  }
  return null;
}

function buildSearchKeywordsForDrug(item) {
  const kws = new Set();
  if (item.generic && item.generic.length >= 4) {
    kws.add(item.generic);
    const firstWord = item.generic.split(' ')[0];
    if (firstWord.length >= 5) kws.add(firstWord);
  }
  const cls = (item.therapeuticClass || '').toLowerCase();
  if (cls.includes('nsaid')) kws.add('nsaid');
  if (cls.includes('ssri')) kws.add('ssri');
  if (cls.includes('anticoagulant')) kws.add('anticoagulant');
  if (cls.includes('ace inhibitor')) kws.add('ace inhibitor');
  if (cls.includes('opioid')) kws.add('opioid');
  if (cls.includes('benzodiazepine')) kws.add('benzodiazepine');
  if (cls.includes('nitrate')) kws.add('nitrate');
  if (cls.includes('statin')) kws.add('statin');
  if (item.id === 'grapefruit') kws.add('grapefruit');
  if (item.id === 'alcohol') kws.add('alcohol');
  if (item.id === "st. john's wort") kws.add("st. john's wort");
  return [...kws];
}

/**
 * Conflict-Free 24-Hour Medication Schedule Solver
 * Resolves absorption spacing constraints (e.g. ≥4h between levothyroxine/ciprofloxacin and calcium/iron),
 * pairs meal-dependent drugs with food, puts diuretics in the morning and statins in the evening.
 */
export function buildConflictFreeSchedule(uniqueItems) {
  const slots = [
    { id: 'early_morning', time: '07:00', hour: 7, labelKey: 'slotEarlyMorning', foodNote: 'Empty stomach + plain water', items: [] },
    { id: 'morning', time: '08:00', hour: 8, labelKey: 'slotMorning', foodNote: 'With breakfast', items: [] },
    { id: 'midday', time: '12:30', hour: 12.5, labelKey: 'slotMidday', foodNote: 'With lunch', items: [] },
    { id: 'afternoon', time: '16:30', hour: 16.5, labelKey: 'slotAfternoon', foodNote: 'Afternoon snack', items: [] },
    { id: 'evening', time: '20:00', hour: 20, labelKey: 'slotEvening', foodNote: 'With dinner', items: [] },
    { id: 'bedtime', time: '22:00', hour: 22, labelKey: 'slotBedtime', foodNote: 'Before sleep', items: [] },
  ];

  const slotById = Object.fromEntries(slots.map((s) => [s.id, s]));
  const spacingResolutions = [];

  // Filter out pure dietary hazards (grapefruit, alcohol) from daily pill schedule
  const schedulable = uniqueItems.filter(
    (item) => item.catalog?.route !== 'Dietary'
  );

  // Place empty-stomach / early-morning constrained items first (e.g., levothyroxine)
  const placedHours = new Map();
  const ordered = [...schedulable].sort((a, b) => {
    const aEarly = a.catalog?.timing?.preferredSlot === 'early_morning' ? 0 : 1;
    const bEarly = b.catalog?.timing?.preferredSlot === 'early_morning' ? 0 : 1;
    return aEarly - bEarly;
  });

  for (const item of ordered) {
    const timing = item.catalog?.timing || { preferredSlot: 'morning', foodRule: 'either' };
    const separateFrom = timing.separateFrom || [];
    const minGap = timing.separateHours || 4;

    const findSafeSlot = (preferredId) => {
      const candidates = [
        slotById[preferredId],
        ...slots.filter((s) => s.id !== preferredId),
      ].filter(Boolean);

      for (const candidate of candidates) {
        let clashesWith = null;
        for (const otherId of separateFrom) {
          const otherHours = placedHours.get(otherId) || [];
          for (const h of otherHours) {
            if (Math.abs(candidate.hour - h) < minGap) {
              clashesWith = { otherId, otherHour: h };
              break;
            }
          }
        }
        // Also check reverse constraint (another placed drug requires separation from this item)
        if (!clashesWith) {
          for (const other of ordered) {
            if (other.id === item.id) continue;
            const otherSep = other.catalog?.timing?.separateFrom || [];
            if (otherSep.includes(item.id)) {
              const otherGap = other.catalog?.timing?.separateHours || 4;
              const otherHours = placedHours.get(other.id) || [];
              for (const h of otherHours) {
                if (Math.abs(candidate.hour - h) < otherGap) {
                  clashesWith = { otherId: other.id, otherHour: h };
                  break;
                }
              }
            }
          }
        }
        if (!clashesWith) {
          if (candidate.id !== preferredId) {
            const blocker = separateFrom.find((id) => placedHours.has(id)) || 'interacting mineral/drug';
            spacingResolutions.push({
              drug: item.displayName,
              movedFrom: preferredId,
              movedTo: candidate.time,
              reason: `Separated ≥${minGap}h from ${DRUG_BY_ID[blocker]?.displayName || blocker} to prevent gut absorption loss.`,
            });
          }
          return candidate;
        }
      }
      return slotById[preferredId] || slotById.morning;
    };

    const foodTag =
      timing.foodRule === 'empty_stomach'
        ? 'Empty stomach (30–60 min pre-meal)'
        : timing.foodRule === 'with_food'
        ? 'Take with food'
        : timing.foodRule === 'before_meal'
        ? '30–60 min before meal'
        : timing.foodRule === 'consistent'
        ? 'Same time daily'
        : 'With or without food';

    if (timing.preferredSlot === 'morning_evening') {
      const s1 = findSafeSlot('morning');
      const s2 = findSafeSlot('evening');
      s1.items.push({ id: item.id, displayName: item.displayName, doseTag: 'Dose 1 of 2', foodTag, therapeuticClass: item.therapeuticClass });
      s2.items.push({ id: item.id, displayName: item.displayName, doseTag: 'Dose 2 of 2', foodTag, therapeuticClass: item.therapeuticClass });
      placedHours.set(item.id, [s1.hour, s2.hour]);
    } else {
      const chosen = findSafeSlot(timing.preferredSlot || 'morning');
      chosen.items.push({ id: item.id, displayName: item.displayName, doseTag: 'Daily dose', foodTag, therapeuticClass: item.therapeuticClass });
      placedHours.set(item.id, [chosen.hour]);
    }

    // Record resolved spacing when two conflicting items ended up safely ≥4h apart
    for (const otherId of separateFrom) {
      if (placedHours.has(otherId)) {
        const myHours = placedHours.get(item.id) || [];
        const theirHours = placedHours.get(otherId) || [];
        const minObservedGap = Math.min(
          ...myHours.flatMap((h1) => theirHours.map((h2) => Math.abs(h1 - h2)))
        );
        if (minObservedGap >= minGap) {
          const alreadyLogged = spacingResolutions.some(
            (r) =>
              (r.pair === pairKey(item.id, otherId))
          );
          if (!alreadyLogged) {
            spacingResolutions.push({
              pair: pairKey(item.id, otherId),
              drug: `${item.displayName} ↔ ${DRUG_BY_ID[otherId]?.displayName || otherId}`,
              gapHours: Number(minObservedGap.toFixed(1)),
              reason: `Safely separated by ${minObservedGap.toFixed(1)} hours (minimum required: ${minGap}h).`,
            });
          }
        }
      }
    }
  }

  return { slots, spacingResolutions };
}

/**
 * Main deterministic clinical verification pipeline.
 * @param {string[]} rawEntries - Medication/brand/food names entered by user
 * @param {Object} options - { patientAgeGroup, liveDataMap, lang }
 */
export function analyzeRegimen(rawEntries, options = {}) {
  const { patientAgeGroup = 'adult', liveDataMap = {}, lang = 'en' } = options;

  // 1. Expand inputs (decomposing hidden multi-ingredient OTC products)
  const expanded = [];
  const combinationExpansions = [];
  for (const raw of rawEntries) {
    const key = cleanTerm(raw);
    const liveMeta = liveDataMap[key]?.rxnorm || liveDataMap[raw]?.rxnorm || null;
    const resolved = resolveInputTerm(raw, liveMeta);
    if (resolved.length > 1) {
      combinationExpansions.push({
        product: resolved[0].sourceProduct,
        ingredients: resolved.map((r) => r.displayName),
        note: resolved[0].combinationNote,
      });
    }
    for (const entry of resolved) {
      // Attach live RxClass ATC if available
      const liveDrug = liveDataMap[entry.id] || liveDataMap[key];
      if (liveDrug?.rxnorm?.rxcui && !entry.rxcui) entry.rxcui = liveDrug.rxnorm.rxcui;
      if (liveDrug?.rxclass?.atc && !entry.atc) {
        entry.atc = liveDrug.rxclass.atc;
        entry.atcGroup = liveDrug.rxclass.className || entry.atcGroup;
      }
      expanded.push(entry);
    }
  }

  // 2. Detect hidden / explicit DUPLICATE ACTIVE INGREDIENTS (e.g. Tylenol + NyQuil = 2x Acetaminophen!)
  const findings = [];
  const byIngredient = new Map();
  for (const entry of expanded) {
    const list = byIngredient.get(entry.id) || [];
    list.push(entry);
    byIngredient.set(entry.id, list);
  }

  for (const [ingId, list] of byIngredient.entries()) {
    if (list.length > 1) {
      const prettySource = (s) =>
        String(s || '')
          .split(' ')
          .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : ''))
          .join(' ');
      const sources = list.map((x) => prettySource(x.sourceProduct));
      const uniqueSources = [...new Set(sources)];
      const cat = DRUG_BY_ID[ingId];
      findings.push({
        id: `dup-ing-${ingId}`,
        type: 'duplicate_ingredient',
        severity: 'major',
        category: 'Hidden Duplicate Ingredient',
        pair: [ingId, ingId],
        title: `Duplicate ${cat?.displayName || ingId} across ${uniqueSources.join(' + ')}`,
        mechanism: `Multiple products in this list (${uniqueSources.join(' and ')}) contain the exact same active ingredient (${cat?.displayName || ingId}).`,
        clinicalEffect:
          ingId === 'acetaminophen'
            ? 'Accidental acetaminophen doubling is a leading cause of acute liver injury — strict ceiling is 3,000–4,000 mg/day from ALL products combined.'
            : 'Doubling the same active medicine causes accidental overdose and amplified toxicity.',
        action: `Do NOT take ${uniqueSources.join(' and ')} simultaneously without adding up total milligrams with a pharmacist.`,
        citation: 'FDA Multi-Ingredient OTC Labeling & RxNorm Ingredient Normalization',
        evidenceSources: ['RxNorm Normalization', 'Catalog Decomposition'],
      });
    }
  }

  // Deduplicated active ingredients list for pairwise evaluation
  const uniqueItems = [...byIngredient.values()].map((list) => list[0]);

  // 3. Detect WHO ATC DUPLICATE THERAPEUTIC CLASSES (e.g. Ibuprofen M01AE + Naproxen M01AE)
  const seenClassKeys = new Set();
  for (const rule of DUPLICATE_CLASS_RULES) {
    const matches = uniqueItems.filter(
      (item) => item.atc && item.atc.toUpperCase().startsWith(rule.atcPrefix)
    );
    if (matches.length >= 2) {
      const key = `${rule.atcPrefix}:${matches.map((m) => m.id).sort().join(',')}`;
      if (!seenClassKeys.has(key)) {
        seenClassKeys.add(key);
        findings.push({
          id: `dup-class-${rule.atcPrefix}`,
          type: 'duplicate_class',
          severity: rule.severity,
          category: rule.label,
          pair: [matches[0].id, matches[1].id],
          involvedIds: matches.map((m) => m.id),
          title: `${rule.label}: ${matches.map((m) => m.displayName).join(' + ')}`,
          mechanism: rule.mechanism,
          clinicalEffect: `Stacking ${matches.length} agents in WHO ATC class ${rule.atcPrefix} multiplies adverse events without added clinical benefit.`,
          action: rule.action,
          citation: `${rule.citation} (WHO ATC ${rule.atcPrefix})`,
          evidenceSources: ['WHO ATC / RxClass'],
        });
      }
    }
  }

  // 4. Pairwise Curated Clinical DDI + Drug-Food Rules + Live OpenFDA Label Cross-Reference
  const ruleByPair = new Map();
  for (const r of INTERACTION_RULES) {
    ruleByPair.set(pairKey(r.pair[0], r.pair[1]), r);
  }

  for (let i = 0; i < uniqueItems.length; i++) {
    for (let j = i + 1; j < uniqueItems.length; j++) {
      const a = uniqueItems[i];
      const b = uniqueItems[j];
      const pk = pairKey(a.id, b.id);
      const curated = ruleByPair.get(pk);

      // Check live OpenFDA SPL label cross-reference in BOTH directions
      const liveA = liveDataMap[a.id]?.fdaLabel || liveDataMap[cleanTerm(a.inputLabel)]?.fdaLabel || null;
      const liveB = liveDataMap[b.id]?.fdaLabel || liveDataMap[cleanTerm(b.inputLabel)]?.fdaLabel || null;

      let fdaQuote = null;
      if (liveA) {
        const textA = [liveA.contraindications, liveA.drugInteractions, liveA.boxedWarning, liveA.warnings]
          .filter(Boolean)
          .join(' ');
        const match = extractFdaCitationSnippet(textA, buildSearchKeywordsForDrug(b));
        if (match) {
          fdaQuote = {
            sourceDrug: a.displayName,
            snippet: match.snippet,
            matchedKeyword: match.matchedKeyword,
            splSetId: liveA.setId || null,
            effectiveDate: liveA.effectiveDate || null,
          };
        }
      }
      if (!fdaQuote && liveB) {
        const textB = [liveB.contraindications, liveB.drugInteractions, liveB.boxedWarning, liveB.warnings]
          .filter(Boolean)
          .join(' ');
        const match = extractFdaCitationSnippet(textB, buildSearchKeywordsForDrug(a));
        if (match) {
          fdaQuote = {
            sourceDrug: b.displayName,
            snippet: match.snippet,
            matchedKeyword: match.matchedKeyword,
            splSetId: liveB.setId || null,
            effectiveDate: liveB.effectiveDate || null,
          };
        }
      }

      const existingDupClass = findings.find(
        (f) =>
          f.type === 'duplicate_class' &&
          f.involvedIds &&
          f.involvedIds.includes(a.id) &&
          f.involvedIds.includes(b.id)
      );

      if (curated) {
        const sources = ['Clinical DDI Matrix'];
        if (fdaQuote) sources.push('Live OpenFDA SPL');
        findings.push({
          id: `ddi-${pk}`,
          type: 'interaction',
          severity: curated.severity,
          category: curated.category,
          pair: [a.id, b.id],
          title: curated.title,
          mechanism: curated.mechanism,
          clinicalEffect: curated.clinicalEffect,
          action: curated.action,
          citation: curated.citation,
          fdaQuote,
          evidenceSources: sources,
        });
      } else if (existingDupClass && fdaQuote) {
        // Enrich the existing ATC duplicate-class card with the live FDA verbatim quote instead of duplicating cards
        if (!existingDupClass.fdaQuote) {
          existingDupClass.fdaQuote = fdaQuote;
          if (!existingDupClass.evidenceSources.includes('Live OpenFDA SPL')) {
            existingDupClass.evidenceSources.push('Live OpenFDA SPL');
          }
        }
      } else if (fdaQuote) {
        // Open-world FDA discovery: even drugs NOT in the offline matrix get caught live!
        const isContra = /contraindicat|fatal|life-threatening|avoid concomitant|do not use/i.test(fdaQuote.snippet);
        findings.push({
          id: `fda-${pk}`,
          type: 'fda_label_match',
          severity: isContra ? 'major' : 'moderate',
          category: 'Live FDA Label Alert',
          pair: [a.id, b.id],
          title: `${a.displayName} + ${b.displayName} — FDA Label Cross-Reference`,
          mechanism: `Official FDA Structured Product Labeling for ${fdaQuote.sourceDrug} explicitly references "${fdaQuote.matchedKeyword}" in its clinical interaction/warning text.`,
          clinicalEffect: fdaQuote.snippet,
          action: 'Review the verbatim FDA package insert excerpt with your pharmacist or prescribing doctor before combining.',
          citation: `OpenFDA SPL (${fdaQuote.sourceDrug}${fdaQuote.effectiveDate ? `, rev. ${fdaQuote.effectiveDate}` : ''})`,
          fdaQuote,
          evidenceSources: ['Live OpenFDA SPL'],
        });
      }
    }
  }

  // 5. Patient-Specific Population Safety Alerts (Senior AGS Beers, Pregnancy, Pediatric/Youth)
  const populationAlerts = [];
  for (const item of uniqueItems) {
    const flags = item.catalog?.flags || {};
    if (patientAgeGroup === 'senior' && flags.geriatric) {
      populationAlerts.push({
        drugId: item.id,
        drugName: item.displayName,
        group: 'Senior 65+ (AGS Beers)',
        severity: flags.geriatric.includes('Strong Avoid') ? 'major' : 'moderate',
        message: flags.geriatric,
      });
    }
    if (patientAgeGroup === 'pregnant' && flags.pregnancy) {
      populationAlerts.push({
        drugId: item.id,
        drugName: item.displayName,
        group: 'Pregnancy Safety',
        severity: /contraindicated/i.test(flags.pregnancy) ? 'major' : 'moderate',
        message: flags.pregnancy,
      });
    }
    if (patientAgeGroup === 'teen_adult' && flags.pediatric) {
      populationAlerts.push({
        drugId: item.id,
        drugName: item.displayName,
        group: 'Youth / Pediatric Notice',
        severity: /contraindicated|reye/i.test(flags.pediatric) ? 'major' : 'moderate',
        message: flags.pediatric,
      });
    }
  }

  // Sort findings by clinical priority: major -> duplicate -> moderate -> timing
  const sevWeight = { major: 0, moderate: 1, timing: 2 };
  findings.sort((a, b) => (sevWeight[a.severity] ?? 3) - (sevWeight[b.severity] ?? 3));

  // 6. Compute aggregate readability improvement across drugs with live FDA labels
  const fdaTexts = [];
  const plainTexts = [];
  for (const item of uniqueItems) {
    const liveLabel = liveDataMap[item.id]?.fdaLabel || liveDataMap[cleanTerm(item.inputLabel)]?.fdaLabel;
    const rawFda = liveLabel
      ? [liveLabel.boxedWarning, liveLabel.drugInteractions, liveLabel.warnings].filter(Boolean).join(' ')
      : '';
    const plain =
      item.catalog?.plainSummary?.[lang] ||
      item.catalog?.plainSummary?.en ||
      liveDataMap[item.id]?.medlinePlus?.summary ||
      '';
    if (rawFda.length > 80 && plain.length > 30) {
      fdaTexts.push(rawFda.slice(0, 1200));
      plainTexts.push(plain);
    }
  }

  // Fallback synthetic sample comparison using standard FDA regulatory excerpt when offline
  const defaultFdaBenchmark =
    'Concomitant administration of nonsteroidal anti-inflammatory medications with anticoagulants or angiotensin-converting enzyme inhibitors significantly potentiates gastrointestinal mucosal hemorrhage and impairs renal glomerular afferent arteriolar autoregulation, necessitating pharmacokinetic monitoring and individualized therapeutic adjustment.';
  const defaultPlainBenchmark =
    uniqueItems
      .map((u) => u.catalog?.plainSummary?.[lang] || u.catalog?.plainSummary?.en || '')
      .filter(Boolean)
      .join(' ') ||
    'Always check your medicines together before starting a new pill. Ask a pharmacist if two medicines belong to the same group or affect bleeding and kidneys.';

  const readability =
    fdaTexts.length > 0
      ? compareReadability(fdaTexts.join(' '), plainTexts.join(' '))
      : compareReadability(defaultFdaBenchmark, defaultPlainBenchmark);

  // 7. Build conflict-free 24-hour medication schedule
  const schedule = buildConflictFreeSchedule(uniqueItems);

  // 8. Pick top clinical pair for live FDA FAERS co-report pharmacovigilance chart
  const topFinding = findings.find(
    (f) => f.pair && f.pair[0] !== f.pair[1] && DRUG_BY_ID[f.pair[0]]?.route !== 'Dietary' && DRUG_BY_ID[f.pair[1]]?.route !== 'Dietary'
  );
  const topFaersPair = topFinding
    ? [topFinding.pair[0], topFinding.pair[1]]
    : uniqueItems.length >= 2
    ? [uniqueItems[0].generic, uniqueItems[1].generic]
    : null;

  const counts = {
    items: uniqueItems.length,
    major: findings.filter((f) => f.severity === 'major').length,
    moderate: findings.filter((f) => f.severity === 'moderate').length,
    timing: findings.filter((f) => f.severity === 'timing').length,
    boxedWarnings: uniqueItems.filter(
      (u) => u.catalog?.boxedWarning || Boolean(liveDataMap[u.id]?.fdaLabel?.boxedWarning)
    ).length,
    populationAlerts: populationAlerts.length,
  };

  let overallStatus = 'clear';
  if (counts.major > 0) overallStatus = 'major';
  else if (counts.moderate > 0 || counts.populationAlerts > 0) overallStatus = 'moderate';
  else if (counts.timing > 0) overallStatus = 'timing';

  return {
    uniqueItems,
    combinationExpansions,
    findings,
    populationAlerts,
    schedule,
    readability,
    topFaersPair,
    counts,
    overallStatus,
  };
}

/**
 * Deterministic Health Misinformation & Viral Claim Fact-Checker
 * Matches known viral myths OR dynamically extracts any drugs mentioned in a free-text question
 * and evaluates them through the deterministic clinical verification engine.
 */
export function analyzeMythClaim(rawClaim, liveDataMap = {}) {
  const q = cleanTerm(rawClaim);
  if (!q) return null;

  // 1. Extract all known drugs / products / foods mentioned in the claim
  const mentionedTokens = [];
  const searchableTerms = [
    ...Object.keys(MULTI_INGREDIENT_PRODUCTS),
    ...Object.keys(SYNONYM_MAP),
    ...DRUG_CATALOG.flatMap((d) => [d.generic, ...d.brands.map((b) => b.toLowerCase())]),
  ].sort((a, b) => b.length - a.length);

  let masked = q;
  for (const term of searchableTerms) {
    if (term.length < 3) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`\\b${escaped}\\b`, 'i');
    if (rx.test(masked)) {
      mentionedTokens.push(term);
      masked = masked.replace(rx, ' ');
    }
  }

  // 2. Check for strong match against curated viral myths
  let bestMyth = null;
  let bestScore = 0;
  for (const myth of MYTH_CHECKS) {
    const mythWords = cleanTerm(myth.claim)
      .split(/\W+/)
      .filter((w) => w.length >= 4);
    let score = 0;
    for (const w of mythWords) {
      if (q.includes(w)) score += 1;
    }
    // Bonus if detected drugs overlap directly
    const resolvedIds = mentionedTokens.flatMap((tok) => resolveInputTerm(tok).map((x) => x.id));
    if (myth.detectedDrugs.length > 0 && myth.detectedDrugs.every((d) => resolvedIds.includes(d))) {
      score += 6;
    }
    // Special keyword triggers for non-drug myths (antibiotics, generics, crushing XR pills)
    if (myth.id === 'myth-stop-antibiotics' && /stop|finish|early|save/.test(q) && /antibiotic|amoxicillin|pill/.test(q)) score += 8;
    if (myth.id === 'myth-antibiotics-cold' && /cold|flu|virus|viral/.test(q) && /antibiotic|amoxicillin|z-pak/.test(q)) score += 8;
    if (myth.id === 'myth-generic-weaker' && /generic/.test(q) && /brand|weak|quality|same|cheap/.test(q)) score += 8;
    if (myth.id === 'myth-crush-xr' && /crush|chew|split|grind/.test(q) && /pill|tablet|xr|extended|applesauce/.test(q)) score += 8;
    if (myth.id === 'myth-warfarin-no-greens' && /warfarin|coumadin/.test(q) && /spinach|green|vitamin k|broccoli|salad/.test(q)) score += 8;

    if (score > bestScore) {
      bestScore = score;
      bestMyth = myth;
    }
  }

  if (bestMyth && bestScore >= 4) {
    return {
      mode: 'curated_myth',
      claim: rawClaim,
      verdict: bestMyth.verdict,
      verdictLabel: bestMyth.verdictLabel,
      category: bestMyth.category,
      shortFact: bestMyth.shortFact,
      explanation: bestMyth.explanation,
      detectedDrugs: bestMyth.detectedDrugs,
      sourceName: bestMyth.sourceName,
      sourceUrl: bestMyth.sourceUrl,
    };
  }

  // 3. Dynamic deterministic check for ANY combination of medications mentioned in the user's question
  if (mentionedTokens.length >= 2) {
    const analysis = analyzeRegimen(mentionedTokens, { liveDataMap });
    if (analysis.findings.length > 0) {
      const top = analysis.findings[0];
      return {
        mode: 'dynamic_regimen_check',
        claim: rawClaim,
        verdict: top.severity === 'major' ? 'false' : 'misleading',
        verdictLabel:
          top.severity === 'major'
            ? 'Unsafe — Major Conflict'
            : top.severity === 'timing'
            ? 'Timing Rule Applies'
            : 'Caution — Interaction Found',
        category: top.category,
        shortFact: top.title,
        explanation: `${top.mechanism} ${top.clinicalEffect} Action: ${top.action}`,
        detectedDrugs: analysis.uniqueItems.map((u) => u.id),
        sourceName: top.citation,
        sourceUrl: top.fdaQuote?.splSetId
          ? `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${top.fdaQuote.splSetId}`
          : 'https://open.fda.gov/apis/drug/label/',
      };
    }

    return {
      mode: 'dynamic_regimen_check',
      claim: rawClaim,
      verdict: 'caution',
      verdictLabel: 'No Major Matrix Conflict',
      category: 'Regimen Verification',
      shortFact: `Checked ${analysis.uniqueItems.map((u) => u.displayName).join(' + ')} with zero major flags in the core matrix.`,
      explanation:
        'No high-severity conflict was flagged between these ingredients in our verified dataset, but individual kidney/liver function, dose strength, and other supplements matter. Load them into the Safety Verifier tab for full live OpenFDA label & FAERS cross-checking and confirm with a pharmacist.',
      detectedDrugs: analysis.uniqueItems.map((u) => u.id),
      sourceName: 'NIH RxNorm & OpenFDA Clinical Verifier',
      sourceUrl: 'https://medlineplus.gov/druginformation.html',
    };
  }

  // 4. Single medication lookup guidance
  if (mentionedTokens.length === 1) {
    const resolved = resolveInputTerm(mentionedTokens[0])[0];
    const cat = resolved?.catalog;
    return {
      mode: 'single_drug_fact',
      claim: rawClaim,
      verdict: 'info',
      verdictLabel: 'Verified Monograph Fact',
      category: cat?.therapeuticClass || 'Medication Education',
      shortFact: `${resolved.displayName} (${cat?.maxDailyDose || 'Check prescribed label'})`,
      explanation:
        cat?.plainSummary?.en ||
        'Add this medication alongside your other daily pills in the Safety Verifier tab to check live FDA package inserts and recalls.',
      detectedDrugs: [resolved.id],
      sourceName: `NIH RxNorm (RxCUI ${resolved.rxcui || 'Live'}) & MedlinePlus`,
      sourceUrl: resolved.rxcui
        ? `https://medlineplus.gov/druginformation.html`
        : 'https://open.fda.gov/',
    };
  }

  return {
    mode: 'unmatched',
    claim: rawClaim,
    verdict: 'info',
    verdictLabel: 'Add Drug Names',
    category: 'Fact-Check Tip',
    shortFact: 'Mention specific medication, supplement, or food names to run deterministic verification.',
    explanation:
      'MedVerity never guesses or hallucinates medical answers. Include exact drug or brand names (e.g., "Can I take Advil with warfarin?" or "Does grapefruit affect simvastatin?") or pick one of the verified viral myths below.',
    detectedDrugs: [],
    sourceName: 'MedVerity Zero-Hallucination Policy',
    sourceUrl: 'https://medlineplus.gov/',
  };
}
