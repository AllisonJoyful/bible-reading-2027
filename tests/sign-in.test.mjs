import test from 'node:test';
import assert from 'node:assert/strict';
import { errorText, normalizeCode } from '../sign-in.mjs';
import { wrapTemplate } from '../auth-email/prepare.mjs';

test('paste preserves leading zeroes and does not silently strip letters', () => {
  assert.equal(normalizeCode('  012 345\n'), '012345');
  assert.equal(normalizeCode('01‑23–45-67'), '01234567');
  assert.equal(normalizeCode('abc123456'), 'abc123456');
});

test('errors distinguish expired codes, service issues and rate limits without disclosing internal errors', () => {
  assert.match(errorText({code:'otp_expired'},true),/expired/);
  assert.match(errorText({status:429},false),/inbox/);
  assert.match(errorText({status:429},true),/attempts/);
  assert.match(errorText({status:503},false),/temporarily/);
  assert.match(errorText({status:0},true),/connection/);
  assert.doesNotMatch(errorText({message:'private'},true),/private/);
});

test('email wrapper keeps original as exact fallback and guards against double-wrapping', () => {
  const original = '<a href="{{ .ConfirmationURL }}">Log in</a>\n';
  const result = wrapTemplate(original);
  assert.ok(result.endsWith('{{ else }}'+original+'{{ end }}'));
  assert.throws(()=>wrapTemplate(result));
  assert.throws(()=>wrapTemplate(''));
});
