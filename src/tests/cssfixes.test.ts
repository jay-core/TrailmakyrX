import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const css = fs.readFileSync(path.join(__dirname, '../renderer/styles.css'), 'utf8');

describe('the stylesheet', () => {
  it('has no rules or variables for things the interface no longer has', () => {
    for (const c of ['call-mark', 'help-body', 'help-nav', 'std-row', 'tour-note', 'tour-spot']) expect(css, c).not.toMatch(new RegExp(`\\.${c}\\b`));
    expect(css).not.toMatch(/--term\b/);
  });
});
