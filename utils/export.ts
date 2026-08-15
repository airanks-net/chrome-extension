import type { AirDomainPayload } from './types';

export function payloadToJson(data: AirDomainPayload, datasetVersion: string | null): string {
  return `${JSON.stringify({ data, meta: { dataset_version: datasetVersion } }, null, 2)}\n`;
}

export function payloadToMarkdown(data: AirDomainPayload, datasetVersion: string | null): string {
  const files = data.ai_files;
  const fileLine =
    files.status === 'pending'
      ? 'files: pending'
      : `llms.txt ${files.llms_txt ? 'yes' : 'no'} · sitemap ${files.sitemap_xml ? 'yes' : 'no'} · robots ${files.robots_txt ? 'yes' : 'no'}`;
  return [
    `# ${data.hostname}`,
    '',
    `- AIR: ${data.tracked ? `${data.air_score}/10` : 'unranked'}`,
    `- phrases: ${data.phrases_count}`,
    `- brands: ${data.brands_count}`,
    `- ${fileLine}`,
    datasetVersion ? `- dataset: ${datasetVersion}` : null,
    '',
  ]
    .filter((line) => line !== null)
    .join('\n');
}
