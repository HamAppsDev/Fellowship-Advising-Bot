// Builds the public data the site loads. Leaves out our internal review questions.
import fs from 'node:fs';
import { loadData } from './lib.mjs';
export function siteData() {
  const { meta, awards } = loadData();
  const { concentrations } = JSON.parse(fs.readFileSync('data/concentrations.json', 'utf8'));
  return {
    meta: { source_page: meta.source_page, last_checked: awards.map(a => a.last_checked).sort()[0], compass_url: meta.compass_url },
    concentrations,
    awards: awards.map(({ review_notes, verified_by_melissa, melissa_edits, added_by_melissa, last_checked, ...a }) => ({ ...a, verified: verified_by_melissa, last_checked })),
  };
}
