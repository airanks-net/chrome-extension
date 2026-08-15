import { describe, expect, it } from 'vitest';
import type { AirDomainPayload } from '../../utils/types';
import ranked from '../fixtures/payload-ranked.json';
import zero from '../fixtures/payload-zero.json';
import pending from '../fixtures/payload-pending.json';
import blockedBots from '../fixtures/payload-blocked-bots.json';

// Fixtures are full API response bodies per plans/api.md §2: {data: {...}, meta: {dataset_version}}.
type Envelope = { data: AirDomainPayload & { type: string }; meta: { dataset_version: string } };

function assertIsEnvelope(envelope: Envelope) {
  expect(envelope.data.type).toBe('domain');
  expect(typeof envelope.meta.dataset_version).toBe('string');
  const payload = envelope.data;
  expect(typeof payload.hostname).toBe('string');
  expect(typeof payload.tracked).toBe('boolean');
  expect(typeof payload.air_score).toBe('number');
  expect(typeof payload.occurrences).toBe('number');
  expect(typeof payload.phrases_count).toBe('number');
  expect(typeof payload.brands_count).toBe('number');
  expect(payload.ai_files).toBeTruthy();
  expect(['checked', 'pending']).toContain(payload.ai_files.status);
}

describe('payload fixtures parse as {data: AirDomainPayload, meta}', () => {
  it('payload-ranked.json is a fully checked, tracked domain', () => {
    assertIsEnvelope(ranked as Envelope);
    expect(ranked.data.tracked).toBe(true);
    expect(ranked.data.ai_files.status).toBe('checked');
  });

  it('payload-zero.json is untracked with pending ai_files', () => {
    assertIsEnvelope(zero as Envelope);
    expect(zero.data.tracked).toBe(false);
    expect(zero.data.air_score).toBe(0);
    expect(zero.data.ai_files.status).toBe('pending');
  });

  it('payload-pending.json is tracked but still hydrating files', () => {
    assertIsEnvelope(pending as Envelope);
    expect(pending.data.tracked).toBe(true);
    expect(pending.data.ai_files.status).toBe('pending');
  });

  it('payload-blocked-bots.json carries rich robots verdicts', () => {
    assertIsEnvelope(blockedBots as Envelope);
    expect(blockedBots.data.ai_files.status).toBe('checked');
    if (blockedBots.data.ai_files.status === 'checked') {
      expect(blockedBots.data.ai_files.robots_ai_agents).toMatchObject({ GPTBot: 'blocked' });
    }
  });
});
