import { describe, expect, it } from 'vitest';
import { payloadToJson, payloadToMarkdown } from '../../utils/export';
import type { AirDomainPayload } from '../../utils/types';
import ranked from '../fixtures/payload-ranked.json';

const data = ranked.data as AirDomainPayload;

describe('export helpers', () => {
  it('payloadToJson is parseable and keeps the hostname', () => {
    const parsed = JSON.parse(payloadToJson(data, 'v-cobalt')) as { data: AirDomainPayload; meta: { dataset_version: string } };
    expect(parsed.data.hostname).toBe(data.hostname);
    expect(parsed.meta.dataset_version).toBe('v-cobalt');
  });

  it('payloadToMarkdown includes score and counts', () => {
    const md = payloadToMarkdown(data, 'v-cobalt');
    expect(md).toContain(`# ${data.hostname}`);
    expect(md).toContain(`${data.air_score}/10`);
    expect(md).toContain(`phrases: ${data.phrases_count}`);
  });
});
