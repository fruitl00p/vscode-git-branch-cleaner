import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  parseVerboseBranchLine,
  getCurrentBranch,
  listLocalBranches,
  getRepositoryBranches,
  deleteBranch,
  deleteBranches,
} from '../gitService';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf-8' });
}

function createTestRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'gbc-test-'));
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@test.com');
  git(dir, 'config', 'user.name', 'Test');
  execFileSync('touch', ['file.txt'], { cwd: dir });
  git(dir, 'add', '.');
  git(dir, 'commit', '-m', 'initial');
  return dir;
}

function createBareRemote(): string {
  const dir = mkdtempSync(join(tmpdir(), 'gbc-remote-'));
  git(dir, 'init', '--bare', '-b', 'main');
  return dir;
}

describe('parseVerboseBranchLine', () => {
  it('parses a regular branch', () => {
    const result = parseVerboseBranchLine('  feature/abc  abc1234 some commit message');
    expect(result).toEqual({ name: 'feature/abc', isHead: false, isGone: false });
  });

  it('parses the current (HEAD) branch', () => {
    const result = parseVerboseBranchLine('* main              abc1234 [origin/main] commit msg');
    expect(result).toEqual({ name: 'main', isHead: true, isGone: false });
  });

  it('detects gone tracking branch', () => {
    const result = parseVerboseBranchLine('  feature/old       def5678 [origin/feature/old: gone] commit msg');
    expect(result).toEqual({ name: 'feature/old', isHead: false, isGone: true });
  });

  it('handles branch with tracking but not gone', () => {
    const result = parseVerboseBranchLine('  feature/active    aaa1111 [origin/feature/active] working on it');
    expect(result).toEqual({ name: 'feature/active', isHead: false, isGone: false });
  });

  it('handles branch with ahead/behind tracking info', () => {
    const result = parseVerboseBranchLine('  feature/x         bbb2222 [origin/feature/x: ahead 2, behind 1] msg');
    expect(result).toEqual({ name: 'feature/x', isHead: false, isGone: false });
  });

  it('handles local-only branch with no tracking info', () => {
    const result = parseVerboseBranchLine('  feature/local     aaa1111 commit msg without brackets');
    expect(result).toEqual({ name: 'feature/local', isHead: false, isGone: false });
  });

  it('returns null for detached HEAD', () => {
    const result = parseVerboseBranchLine('* (HEAD detached at abc1234)  abc1234 commit msg');
    expect(result).toBeNull();
  });

  it('returns null for empty line', () => {
    expect(parseVerboseBranchLine('')).toBeNull();
    expect(parseVerboseBranchLine('   ')).toBeNull();
  });

  it('returns null for undefined-ish input', () => {
    expect(parseVerboseBranchLine('')).toBeNull();
  });

  it('handles HEAD gone branch', () => {
    const result = parseVerboseBranchLine('* feature/gone-head  abc1234 [origin/feature/gone-head: gone] msg');
    expect(result).toEqual({ name: 'feature/gone-head', isHead: true, isGone: true });
  });
});

describe('gitService (integration)', () => {
  let repoPath: string;

  beforeEach(() => {
    repoPath = createTestRepo();
  });

  afterEach(() => {
    rmSync(repoPath, { recursive: true, force: true });
  });

  describe('getCurrentBranch', () => {
    it('returns the current branch name', async () => {
      expect(await getCurrentBranch(repoPath)).toBe('main');
    });

    it('reflects branch switches', async () => {
      git(repoPath, 'checkout', '-b', 'feature/test');
      expect(await getCurrentBranch(repoPath)).toBe('feature/test');
    });
  });

  describe('listLocalBranches', () => {
    it('lists a single branch for a fresh repo', async () => {
      const branches = await listLocalBranches(repoPath);
      expect(branches).toHaveLength(1);
      expect(branches[0]).toMatchObject({ name: 'main', isHead: true, isMerged: true, isGone: false });
    });

    it('detects merged branches', async () => {
      git(repoPath, 'checkout', '-b', 'feature/merged');
      execFileSync('touch', ['feature.txt'], { cwd: repoPath });
      git(repoPath, 'add', '.');
      git(repoPath, 'commit', '-m', 'feature work');
      git(repoPath, 'checkout', 'main');
      git(repoPath, 'merge', 'feature/merged');

      const branches = await listLocalBranches(repoPath);
      const merged = branches.find((b) => b.name === 'feature/merged');
      expect(merged).toMatchObject({ isMerged: true, isGone: false, isHead: false });
    });

    it('detects unmerged branches', async () => {
      git(repoPath, 'checkout', '-b', 'feature/unmerged');
      execFileSync('touch', ['unmerged.txt'], { cwd: repoPath });
      git(repoPath, 'add', '.');
      git(repoPath, 'commit', '-m', 'unmerged work');
      git(repoPath, 'checkout', 'main');

      const branches = await listLocalBranches(repoPath);
      const unmerged = branches.find((b) => b.name === 'feature/unmerged');
      expect(unmerged).toMatchObject({ isMerged: false, isGone: false });
    });

    it('detects gone branches when remote tracking branch is deleted', async () => {
      const remotePath = createBareRemote();
      try {
        git(repoPath, 'remote', 'add', 'origin', remotePath);
        git(repoPath, 'push', '-u', 'origin', 'main');

        git(repoPath, 'checkout', '-b', 'feature/will-be-gone');
        execFileSync('touch', ['gone.txt'], { cwd: repoPath });
        git(repoPath, 'add', '.');
        git(repoPath, 'commit', '-m', 'gone branch');
        git(repoPath, 'push', '-u', 'origin', 'feature/will-be-gone');

        git(repoPath, 'checkout', 'main');
        git(remotePath, 'branch', '-D', 'feature/will-be-gone');
        git(repoPath, 'fetch', '--prune');

        const branches = await listLocalBranches(repoPath);
        const gone = branches.find((b) => b.name === 'feature/will-be-gone');
        expect(gone).toMatchObject({ isGone: true, isMerged: false });
      } finally {
        rmSync(remotePath, { recursive: true, force: true });
      }
    });

    it('local-only branches are not marked as gone', async () => {
      git(repoPath, 'checkout', '-b', 'feature/local-only');
      git(repoPath, 'checkout', 'main');

      const branches = await listLocalBranches(repoPath);
      const localOnly = branches.find((b) => b.name === 'feature/local-only');
      expect(localOnly).toMatchObject({ isGone: false });
    });
  });

  describe('getRepositoryBranches', () => {
    it('returns full repo info with branches', async () => {
      git(repoPath, 'checkout', '-b', 'feature/a');
      git(repoPath, 'checkout', 'main');
      git(repoPath, 'checkout', '-b', 'feature/b');
      git(repoPath, 'checkout', 'main');

      const info = await getRepositoryBranches(repoPath);
      expect(info.currentBranch).toBe('main');
      expect(info.branches).toHaveLength(3);
      expect(info.branches.map((b) => b.name).sort()).toEqual(['feature/a', 'feature/b', 'main']);
    });

    it('extracts repository name from path', async () => {
      const info = await getRepositoryBranches(repoPath);
      const expectedName = repoPath.split('/').pop();
      expect(info.repositoryName).toBe(expectedName);
    });
  });

  describe('deleteBranch', () => {
    it('successfully deletes a merged branch', async () => {
      git(repoPath, 'checkout', '-b', 'feature/to-delete');
      git(repoPath, 'checkout', 'main');

      const result = await deleteBranch(repoPath, 'feature/to-delete', false);
      expect(result).toMatchObject({ success: true, branch: 'feature/to-delete' });

      const branches = await listLocalBranches(repoPath);
      expect(branches.find((b) => b.name === 'feature/to-delete')).toBeUndefined();
    });

    it('fails to safe-delete an unmerged branch', async () => {
      git(repoPath, 'checkout', '-b', 'feature/unmerged');
      execFileSync('touch', ['unmerged.txt'], { cwd: repoPath });
      git(repoPath, 'add', '.');
      git(repoPath, 'commit', '-m', 'unmerged');
      git(repoPath, 'checkout', 'main');

      const result = await deleteBranch(repoPath, 'feature/unmerged', false);
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('force-deletes an unmerged branch', async () => {
      git(repoPath, 'checkout', '-b', 'feature/unmerged');
      execFileSync('touch', ['unmerged.txt'], { cwd: repoPath });
      git(repoPath, 'add', '.');
      git(repoPath, 'commit', '-m', 'unmerged');
      git(repoPath, 'checkout', 'main');

      const result = await deleteBranch(repoPath, 'feature/unmerged', true);
      expect(result.success).toBe(true);
    });

    it('returns error for non-existent branch', async () => {
      const result = await deleteBranch(repoPath, 'nonexistent', false);
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('deleteBranches', () => {
    it('deletes multiple branches in batch', async () => {
      git(repoPath, 'checkout', '-b', 'feature/a');
      git(repoPath, 'checkout', 'main');
      git(repoPath, 'checkout', '-b', 'feature/b');
      git(repoPath, 'checkout', 'main');

      const results = await deleteBranches(repoPath, ['feature/a', 'feature/b'], false);
      expect(results).toHaveLength(2);
      expect(results.every((r) => r.success)).toBe(true);
    });

    it('returns individual results for mixed success/failure', async () => {
      git(repoPath, 'checkout', '-b', 'feature/merged');
      git(repoPath, 'checkout', 'main');

      git(repoPath, 'checkout', '-b', 'feature/unmerged');
      execFileSync('touch', ['unmerged.txt'], { cwd: repoPath });
      git(repoPath, 'add', '.');
      git(repoPath, 'commit', '-m', 'unmerged');
      git(repoPath, 'checkout', 'main');

      const results = await deleteBranches(repoPath, ['feature/merged', 'feature/unmerged'], false);
      expect(results).toHaveLength(2);

      const merged = results.find((r) => r.branch === 'feature/merged');
      const unmerged = results.find((r) => r.branch === 'feature/unmerged');
      expect(merged?.success).toBe(true);
      expect(unmerged?.success).toBe(false);
    });

    it('handles empty branch list', async () => {
      const results = await deleteBranches(repoPath, [], false);
      expect(results).toHaveLength(0);
    });
  });
});
