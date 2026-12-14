import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Regression guard for the Employee Follow-ups supervision freeze.
 *
 * The component must keep an initial/load-on-filter-change effect. Removing it
 * leaves `loading` at `true` forever and hides the supervision controls behind
 * `busy`. A full React component harness is not part of this project's current
 * test setup, so this focused source contract test protects the exact missing
 * effect until a browser/E2E suite exists.
 */
describe('Employee follow-ups supervision loading contract', () => {
  const source = readFileSync(
    path.join(
      __dirname,
      '../../frontend/features/manager-followups/components/supervision-section.tsx',
    ),
    'utf8',
  );

  it('keeps an initial load effect that also reruns when load changes', () => {
    const effectPattern =
      /useEffect\(\(\)\s*=>\s*\{\s*void load\(\);\s*\},\s*\[load\]\s*\);/g;
    const matches = source.match(effectPattern) ?? [];
    expect(matches).toHaveLength(1);
  });

  it('loads again when search, tab, status or employee filter changes', () => {
    expect(source).toMatch(
      /const load = useCallback\([\s\S]*?\},\s*\[\s*debouncedQuery,\s*tab,\s*status,\s*employeeUserId\s*,?\s*\]\s*\);/,
    );
  });
});
