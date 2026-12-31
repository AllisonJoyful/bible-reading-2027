// Compose locally. No remote reads, settings changes or email sends.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const redirect = 'https://allisonjoyful.github.io/bible-reading-2027/';
const body = readFileSync(new URL('./2027.html', import.meta.url), 'utf8');

export function wrapTemplate(existing) {
  if (!existing?.trim() || !/\{\{\s*\.ConfirmationURL\s*\}\}/.test(existing)) {
    throw new Error('Review the current link template before wrapping it.');
  }
  if (existing.includes(redirect)) throw new Error('Review the existing 2027 condition first.');
  // No whitespace outside the condition. Other redirects render the original body as-is.
  return '{{ if eq .RedirectTo "' + redirect + '" }}' + body + '{{ else }}' + existing + '{{ end }}';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(wrapTemplate(readFileSync(0, 'utf8')));
}
