import test from 'node:test';
import assert from 'node:assert/strict';

import {
  fetchRxNorm,
  fetchRxClass,
  fetchOpenFdaLabel,
  fetchOpenFdaFaersPair,
  fetchOpenFdaRecalls,
  fetchMedlinePlus,
} from '../src/engine/apiClient.js';

test('Live NIH RxNorm + RxClass API resolves warfarin to RxCUI 11289 and WHO ATC B01AA', async () => {
  const rx = await fetchRxNorm('warfarin');
  assert.ok(rx.status === 'live' || rx.status === 'cached', `Expected live/cached, got ${rx.status}`);
  assert.equal(rx.data.rxcui, '11289');

  const cls = await fetchRxClass('11289');
  assert.ok(cls.status === 'live' || cls.status === 'cached');
  assert.equal(cls.data.atc, 'B01AA');
});

test('Live OpenFDA Label + FAERS Co-Reports + Recalls return real federal pharmacovigilance data', async () => {
  const lbl = await fetchOpenFdaLabel('warfarin');
  assert.ok(lbl.status === 'live' || lbl.status === 'cached');
  assert.ok(lbl.data.boxedWarning.length > 40, 'Expected real FDA boxed warning text');
  assert.ok(lbl.data.drugInteractions.length > 40, 'Expected real FDA drug_interactions text');

  const faers = await fetchOpenFdaFaersPair('warfarin', 'aspirin');
  assert.ok(faers.status === 'live' || faers.status === 'cached');
  assert.ok(faers.data.reactions.length >= 3, 'Expected real FAERS co-report reactions');
  assert.ok(faers.data.totalTopReports > 100, 'Expected >100 FAERS co-reports');

  const rec = await fetchOpenFdaRecalls('metformin');
  assert.ok(rec.status === 'live' || rec.status === 'cached');
  assert.ok(Array.isArray(rec.data));
});

test('Live NIH MedlinePlus Connect returns official English and Spanish patient guides', async () => {
  const en = await fetchMedlinePlus('11289', 'en');
  assert.ok(en.status === 'live' || en.status === 'cached');
  assert.ok(en.data.summary.toLowerCase().includes('warfarin'));

  const es = await fetchMedlinePlus('11289', 'es');
  assert.ok(es.status === 'live' || es.status === 'cached');
  assert.ok(es.data.summary.toLowerCase().includes('warfarina'));
});

test('Graceful offline fallback returns structured status without throwing when network fails', async () => {
  const failingFetch = async () => {
    throw new Error('Simulated offline network');
  };
  const rx = await fetchRxNorm('unseen_offline_drug_xyz', failingFetch);
  assert.equal(rx.status, 'offline');
  assert.equal(rx.data, null);

  const faers = await fetchOpenFdaFaersPair('unseen_a', 'unseen_b', failingFetch);
  assert.equal(faers.status, 'offline');
  assert.equal(faers.data, null);
});
