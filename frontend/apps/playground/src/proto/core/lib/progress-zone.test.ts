import type { Study } from '@studyclub/types';
import assert from 'node:assert/strict';
import test from 'node:test';


import { progressZoneLabel } from './progress-zone';

const study = (mode: 'all' | 'selected' | 'unset', zones: string[] = []) =>
  ({ recruitmentTimeZones: { mode, zones } }) as unknown as Study;

test('진행 시간대는 동시 · 한국 단독 · 미국 단독으로 말한다', () => {
  assert.equal(progressZoneLabel(study('all'), 'ko'), '한국 미국 동시 진행');
  assert.equal(progressZoneLabel(study('selected', ['Asia/Seoul', 'America/Los_Angeles']), 'ko'), '한국 미국 동시 진행');
  assert.equal(progressZoneLabel(study('selected', ['Asia/Seoul']), 'ko'), '한국 단독 진행');
  assert.equal(progressZoneLabel(study('selected', ['America/New_York']), 'ko'), '미국 단독 진행');
});

test('미정과 그 밖의 지역은 기존 문구를 쓴다', () => {
  assert.equal(progressZoneLabel(study('unset'), 'ko'), '미정');
  assert.doesNotMatch(progressZoneLabel(study('selected', ['America/Toronto']), 'ko'), /진행/);
});
