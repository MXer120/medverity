import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveInputTerm,
  analyzeRegimen,
  buildConflictFreeSchedule,
  extractFdaCitationSnippet,
  analyzeMythClaim,
} from '../src/engine/clinicalEngine.js';
import { analyzeReadability, compareReadability } from '../src/engine/readability.js';
import { renderInteractionNetworkSvg, renderFaersBarSvg, renderReadabilityMeter } from '../src/ui/charts.js';

test('resolveInputTerm handles brands, international synonyms, and typos', () => {
  const advil = resolveInputTerm('Advil');
  assert.equal(advil.length, 1);
  assert.equal(advil[0].id, 'ibuprofen');
  assert.equal(advil[0].rxcui, '5640');

  const typo = resolveInputTerm('ibuprofin');
  assert.equal(typo[0].id, 'ibuprofen');

  const eu = resolveInputTerm('Paracetamol');
  assert.equal(eu[0].id, 'acetaminophen');
});

test('multi-ingredient OTC decomposition catches hidden duplicate acetaminophen (Tylenol + NyQuil)', () => {
  const res = analyzeRegimen(['Tylenol', 'NyQuil', 'Advil', 'Aleve']);
  const dupAcet = res.findings.find(
    (f) => f.type === 'duplicate_ingredient' && f.pair[0] === 'acetaminophen'
  );
  assert.ok(dupAcet, 'Expected hidden duplicate acetaminophen alert');
  assert.equal(dupAcet.severity, 'major');

  const dupNsaid = res.findings.find(
    (f) => f.type === 'duplicate_class' && f.id === 'dup-class-M01AE'
  );
  assert.ok(dupNsaid, 'Expected WHO ATC M01AE duplicate NSAID class alert');
  assert.equal(dupNsaid.severity, 'major');
});

test('senior polypharmacy preset detects bleeding synergies, kidney stress, and AGS Beers alerts', () => {
  const res = analyzeRegimen(['warfarin', 'aspirin', 'ibuprofen', 'lisinopril'], {
    patientAgeGroup: 'senior',
  });
  assert.ok(res.counts.major >= 2, `Expected >=2 major risks, got ${res.counts.major}`);
  assert.ok(
    res.findings.some((f) => f.pair.includes('warfarin') && f.pair.includes('ibuprofen')),
    'Expected Warfarin + Ibuprofen major interaction'
  );
  assert.ok(
    res.findings.some((f) => f.pair.includes('lisinopril') && f.pair.includes('ibuprofen')),
    'Expected Lisinopril + Ibuprofen kidney interaction'
  );
  assert.ok(res.populationAlerts.length >= 2, 'Expected Senior 65+ AGS Beers population alerts');
});

test('schedule solver automatically separates levothyroxine and calcium carbonate by >= 4 hours', () => {
  const res = analyzeRegimen(['levothyroxine', 'calcium carbonate', 'simvastatin', 'grapefruit']);
  const timingAlert = res.findings.find(
    (f) => f.severity === 'timing' && f.pair.includes('levothyroxine') && f.pair.includes('calcium carbonate')
  );
  assert.ok(timingAlert, 'Expected timing absorption warning for levothyroxine + calcium');

  const levoSlot = res.schedule.slots.find((s) => s.items.some((i) => i.id === 'levothyroxine'));
  const calcSlot = res.schedule.slots.find((s) => s.items.some((i) => i.id === 'calcium carbonate'));
  assert.ok(levoSlot && calcSlot, 'Both drugs should be scheduled');
  assert.ok(
    Math.abs(calcSlot.hour - levoSlot.hour) >= 4,
    `Expected >=4h gap, got ${Math.abs(calcSlot.hour - levoSlot.hour)}h`
  );
  assert.ok(res.schedule.spacingResolutions.length >= 1, 'Expected logged auto-spacing resolution');

  const gfRisk = res.findings.find(
    (f) => f.severity === 'major' && f.pair.includes('simvastatin') && f.pair.includes('grapefruit')
  );
  assert.ok(gfRisk, 'Expected major CYP3A4 grapefruit + simvastatin warning');
});

test('live OpenFDA SPL bidirectional text matcher catches open-world drugs not in offline matrix', () => {
  const mockLiveMap = {
    metronidazole: {
      rxnorm: { rxcui: '6922', genericName: 'metronidazole', displayName: 'Metronidazole' },
      fdaLabel: {
        setId: 'demo-set-id-123',
        effectiveDate: '2026-01-15',
        drugInteractions: 'Psychotic reactions and severe disulfiram-like nausea have been reported in patients using metronidazole and alcohol concurrently.',
      },
    },
  };

  const res = analyzeRegimen(['metronidazole', 'alcohol'], { liveDataMap: mockLiveMap });
  const liveMatch = res.findings.find((f) => f.type === 'fda_label_match');
  assert.ok(liveMatch, 'Expected live FDA label cross-reference finding for metronidazole + alcohol');
  assert.equal(liveMatch.fdaQuote.splSetId, 'demo-set-id-123');
});

test('readability engine quantifies grade drop between dense FDA text and plain language', () => {
  const denseFda =
    'Concomitant administration of nonsteroidal anti-inflammatory medications with vitamin K antagonist anticoagulants significantly potentiates gastrointestinal mucosal ulceration and life-threatening intracranial hemorrhage necessitating hematological surveillance.';
  const plainGuide =
    'Do not take ibuprofen with warfarin. Taking both raises your risk of serious stomach bleeding. Ask your pharmacist for a safer pain option.';
  const cmp = compareReadability(denseFda, plainGuide);
  assert.ok(cmp.hasComparison);
  assert.ok(cmp.fda.fkGrade > 13, `Expected FDA grade >13, got ${cmp.fda.fkGrade}`);
  assert.ok(cmp.plain.fkGrade < 8.5, `Expected plain grade <8.5, got ${cmp.plain.fkGrade}`);
  assert.ok(cmp.gradeDrop >= 5, `Expected >=5 grade level drop, got ${cmp.gradeDrop}`);
});

test('myth fact-checker debunks viral claims and dynamically evaluates free-text drug questions', () => {
  const m1 = analyzeMythClaim('Can I take Advil and Aleve together for faster pain relief?');
  assert.equal(m1.verdict, 'false');
  assert.ok(m1.sourceUrl.includes('fda.gov'));

  const m2 = analyzeMythClaim('Is it safe to take Viagra with nitroglycerin?');
  assert.equal(m2.verdict, 'false');
  assert.ok(m2.explanation.toLowerCase().includes('blood pressure') || m2.explanation.toLowerCase().includes('contraindicated'));

  const m3 = analyzeMythClaim('Can I stop antibiotics once my fever goes away?');
  assert.equal(m3.verdict, 'false');
  assert.ok(m3.sourceUrl.includes('who.int'));
});

test('SVG renderers output valid accessible SVG without throwing', () => {
  const res = analyzeRegimen(['warfarin', 'aspirin', 'ibuprofen']);
  const netSvg = renderInteractionNetworkSvg(res.uniqueItems, res.findings);
  assert.ok(netSvg.includes('<svg') && netSvg.includes('Warfarin') && netSvg.includes('MAJOR'));

  const faersSvg = renderFaersBarSvg({
    pair: ['WARFARIN', 'ASPIRIN'],
    totalTopReports: 2800,
    lastUpdated: '2026-10-28',
    reactions: [{ term: 'INTERNATIONAL NORMALISED RATIO INCREASED', count: 976 }],
    disclaimer: 'Spontaneous signal.',
  });
  assert.ok(faersSvg.includes('<svg') && faersSvg.includes('976'));

  const meterHtml = renderReadabilityMeter(res.readability);
  assert.ok(meterHtml.includes('Flesch-Kincaid'));
});
