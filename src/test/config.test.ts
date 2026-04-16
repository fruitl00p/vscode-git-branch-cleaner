import { describe, it, expect, vi } from 'vitest';
import { BranchInfo } from '../types';

vi.mock('vscode', () => ({
  workspace: {
    getConfiguration: () => ({
      get: <T>(_key: string, defaultValue: T) => defaultValue,
    }),
  },
}));

const { getConfig, isProtectedBranch, filterDeletableBranches } = await import('../config');

const defaultConfig = {
  protectedBranches: ['main', 'master', 'develop', 'release'],
  protectedPatterns: ['release/*', 'hotfix/*'],
  autoCheckMerged: true,
  confirmBeforeDelete: true,
  forceDeleteUnmerged: false,
};

describe('getConfig', () => {
  it('returns default configuration values', () => {
    const config = getConfig();
    expect(config).toEqual(defaultConfig);
  });
});

describe('isProtectedBranch', () => {
  it('protects exact-match branches', () => {
    expect(isProtectedBranch('main', defaultConfig)).toBe(true);
    expect(isProtectedBranch('master', defaultConfig)).toBe(true);
    expect(isProtectedBranch('develop', defaultConfig)).toBe(true);
    expect(isProtectedBranch('release', defaultConfig)).toBe(true);
  });

  it('protects pattern-matched branches', () => {
    expect(isProtectedBranch('release/1.0', defaultConfig)).toBe(true);
    expect(isProtectedBranch('release/2024-q1', defaultConfig)).toBe(true);
    expect(isProtectedBranch('hotfix/urgent', defaultConfig)).toBe(true);
    expect(isProtectedBranch('hotfix/CVE-2024-1234', defaultConfig)).toBe(true);
  });

  it('allows non-protected branches', () => {
    expect(isProtectedBranch('feature/cool-thing', defaultConfig)).toBe(false);
    expect(isProtectedBranch('bugfix/broken', defaultConfig)).toBe(false);
    expect(isProtectedBranch('chore/deps', defaultConfig)).toBe(false);
  });

  it('handles empty protection lists', () => {
    const emptyConfig = { ...defaultConfig, protectedBranches: [], protectedPatterns: [] };
    expect(isProtectedBranch('main', emptyConfig)).toBe(false);
    expect(isProtectedBranch('release/1.0', emptyConfig)).toBe(false);
  });

  it('is case-sensitive', () => {
    expect(isProtectedBranch('Main', defaultConfig)).toBe(false);
    expect(isProtectedBranch('MAIN', defaultConfig)).toBe(false);
  });
});

describe('filterDeletableBranches', () => {
  const branches: BranchInfo[] = [
    { name: 'main', isMerged: true, isGone: false, isHead: true },
    { name: 'develop', isMerged: true, isGone: false, isHead: false },
    { name: 'feature/old', isMerged: true, isGone: false, isHead: false },
    { name: 'feature/wip', isMerged: false, isGone: false, isHead: false },
    { name: 'feature/gone-remote', isMerged: false, isGone: true, isHead: false },
    { name: 'release/2.0', isMerged: true, isGone: false, isHead: false },
    { name: 'hotfix/urgent', isMerged: false, isGone: false, isHead: false },
  ];

  it('excludes HEAD, protected names, and protected patterns', () => {
    const result = filterDeletableBranches(branches, defaultConfig);
    const names = result.map((b) => b.name);
    expect(names).toEqual(['feature/old', 'feature/wip', 'feature/gone-remote']);
  });

  it('preserves merged/unmerged and gone status', () => {
    const result = filterDeletableBranches(branches, defaultConfig);
    expect(result.find((b) => b.name === 'feature/old')?.isMerged).toBe(true);
    expect(result.find((b) => b.name === 'feature/wip')?.isMerged).toBe(false);
    expect(result.find((b) => b.name === 'feature/gone-remote')?.isGone).toBe(true);
  });

  it('returns all non-HEAD branches when protection is empty', () => {
    const emptyConfig = { ...defaultConfig, protectedBranches: [], protectedPatterns: [] };
    const result = filterDeletableBranches(branches, emptyConfig);
    expect(result).toHaveLength(6);
    expect(result.find((b) => b.name === 'main')).toBeUndefined();
  });

  it('returns empty array when all branches are protected or HEAD', () => {
    const onlyProtected: BranchInfo[] = [
      { name: 'main', isMerged: true, isGone: false, isHead: true },
      { name: 'develop', isMerged: true, isGone: false, isHead: false },
    ];
    const result = filterDeletableBranches(onlyProtected, defaultConfig);
    expect(result).toHaveLength(0);
  });
});
