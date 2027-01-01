// Claude が自分から入れた予定の色が、ほかの人の色と重ならないこと(2026-11-27 本人の希望)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const core = readFileSync(new URL('../core.js', import.meta.url), 'utf8');
const pick = re => (core.match(re) || [])[1];

test('Claude の色は、メンバーが選べる色・ふたりの色と違う', () => {
  const claude = pick(/CLAUDE_COLOR = '(#[0-9A-Fa-f]{6})'/);
  const shared = pick(/SHARED_COLOR = '(#[0-9A-Fa-f]{6})'/);
  const palette = [...core.slice(core.indexOf('PALETTE'), core.indexOf(']];', core.indexOf('PALETTE'))).matchAll(/'(#[0-9A-Fa-f]{6})'/g)].map(m => m[1].toUpperCase());
  assert.ok(claude && shared && palette.length >= 10);
  assert.ok(!palette.includes(claude.toUpperCase()), 'メンバーの色と重なっています');
  assert.notEqual(claude.toUpperCase(), shared.toUpperCase());
});

// 予定を入れたSQL(027)の中身は公開しない置き場へ移したため、その中身を確かめる試験は外した(2027-01-02)
