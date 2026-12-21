import assert from 'node:assert/strict';
import test from 'node:test';
import { assessClaim, type ClaimEvidence } from './epistemic-reasoning.js';

const evidence = (sourceId: string, polarity: ClaimEvidence['polarity'], reliability = 1): ClaimEvidence => ({
  sourceId, polarity, reliability, relevance: 1,
});

test('returns YES only when support is decisive and opposition is low', () => {
  assert.equal(assessClaim([
    evidence('sensor-a', 'supports'),
    evidence('sensor-b', 'supports'),
    evidence('sensor-c', 'contradicts', 0.1),
  ]).verdict, 'YES');
});

test('returns NO only when contradiction is decisive and support is low', () => {
  assert.equal(assessClaim([
    evidence('source-a', 'contradicts'),
    evidence('source-b', 'contradicts'),
    evidence('source-c', 'supports', 0.1),
  ]).verdict, 'NO');
});

test('returns I_DONT_KNOW when evidence is absent, weak or materially conflicted', () => {
  assert.equal(assessClaim([]).verdict, 'I_DONT_KNOW');
  assert.equal(assessClaim([evidence('weak', 'supports', 0.2)]).verdict, 'I_DONT_KNOW');
  assert.equal(assessClaim([
    evidence('support', 'supports'),
    evidence('contradiction', 'contradicts'),
  ]).verdict, 'I_DONT_KNOW');
});

test('counts each evidence source only once', () => {
  const assessment = assessClaim([
    evidence('same-source', 'supports'),
    evidence('same-source', 'supports'),
  ]);
  assert.equal(assessment.independentSourceCount, 1);
});

test('retains contradictory observations from one source without counting it twice', () => {
  const assessment = assessClaim([
    evidence('same-sensor', 'supports'),
    evidence('same-sensor', 'contradicts'),
  ]);
  assert.equal(assessment.independentSourceCount, 1);
  assert.equal(assessment.verdict, 'I_DONT_KNOW');
});

test('normalizes source identifiers before counting independent sources', () => {
  const assessment = assessClaim([
    evidence('sensor-a', 'supports'),
    evidence(' sensor-a ', 'supports'),
  ]);
  assert.equal(assessment.independentSourceCount, 1);
});

test('rejects malformed evidence records and unknown polarity values', () => {
  assert.throws(
    () => assessClaim([null] as unknown as ClaimEvidence[]),
    /Each evidence item must be an object/,
  );
  assert.throws(
    () => assessClaim([{ ...evidence('source', 'supports'), polarity: 'unknown' }] as unknown as ClaimEvidence[]),
    /valid polarity/,
  );
  assert.throws(
    () => assessClaim([{ ...evidence('source', 'supports'), sourceId: '   ' }]),
    /source ID/,
  );
  assert.throws(
    () => assessClaim(null as unknown as ClaimEvidence[]),
    /Evidence must be an array/,
  );
});

test('rejects invalid evidence values and policies', () => {
  assert.throws(() => assessClaim([evidence('bad', 'supports', 2)]), RangeError);
  assert.throws(() => assessClaim([], { decisiveShare: 0.5 }), RangeError);
  assert.throws(() => assessClaim([], { minimumEvidenceStrength: Number.NaN }), RangeError);
});
