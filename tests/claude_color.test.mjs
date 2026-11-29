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

test('Claude の予定は、マイグレーションで「自分だけ」として入れる', () => {
  const sql = readFileSync(new URL('../supabase/migration_027_経済指標と決算の予定.sql', import.meta.url), 'utf8');
  assert.match(sql, /'claude'/);
  assert.match(sql, /is_private[^;]*true|true[^;]*is_private/s);
  assert.doesNotMatch(sql, /is_private\s*=\s*false/);
});
