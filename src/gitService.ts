import { execFile } from 'child_process';
import { promisify } from 'util';
import type { BranchInfo, DeleteResult, RepositoryBranches } from './types';

const execFileAsync = promisify(execFile);

async function runGit(repositoryPath: string, ...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd: repositoryPath,
    timeout: 30_000,
  });
  return stdout;
}

/**
 * Parses a line from `git branch -vv` output.
 *
 * Format: "  name  hash [tracking-info] message" or "* name  hash [tracking-info] message"
 * The `[gone]` marker appears inside tracking info as `[origin/branch: gone]`.
 */
export function parseVerboseBranchLine(line: string): { name: string; isHead: boolean; isGone: boolean } | null {
  if (!line || !line.trim()) return null;

  const isHead = line.startsWith('* ');
  const content = line.slice(2).trim();

  const name = content.split(/\s+/)[0];
  if (!name || name.startsWith('(HEAD')) return null;

  const isGone = /\[.+: gone\]/.test(content);

  return { name, isHead, isGone };
}

export async function getCurrentBranch(repositoryPath: string): Promise<string> {
  const output = await runGit(repositoryPath, 'rev-parse', '--abbrev-ref', 'HEAD');
  return output.trim();
}

function parseMergedBranchName(line: string): string {
  return line.replace(/^\*?\s+/, '').trim();
}

export async function listLocalBranches(repositoryPath: string): Promise<BranchInfo[]> {
  const [verboseOutput, mergedOutput] = await Promise.all([
    runGit(repositoryPath, 'branch', '-vv'),
    runGit(repositoryPath, 'branch', '--merged'),
  ]);

  const mergedNames = new Set(
    mergedOutput.split('\n').map(parseMergedBranchName).filter(Boolean)
  );

  return verboseOutput
    .split('\n')
    .map(parseVerboseBranchLine)
    .filter((b): b is NonNullable<ReturnType<typeof parseVerboseBranchLine>> => b !== null)
    .map((b) => ({
      name: b.name,
      isHead: b.isHead,
      isMerged: mergedNames.has(b.name),
      isGone: b.isGone,
    }));
}

export async function getRepositoryBranches(repositoryPath: string): Promise<RepositoryBranches> {
  const [currentBranch, branches] = await Promise.all([
    getCurrentBranch(repositoryPath),
    listLocalBranches(repositoryPath),
  ]);

  const repositoryName = repositoryPath.split('/').pop() ?? repositoryPath;

  return { repositoryPath, repositoryName, currentBranch, branches };
}

export async function deleteBranch(
  repositoryPath: string,
  branchName: string,
  force: boolean
): Promise<DeleteResult> {
  const flag = force ? '-D' : '-d';
  try {
    await runGit(repositoryPath, 'branch', flag, branchName);
    return { branch: branchName, repositoryPath, success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return { branch: branchName, repositoryPath, success: false, error: message };
  }
}

export async function deleteBranches(
  repositoryPath: string,
  branchNames: string[],
  force: boolean
): Promise<DeleteResult[]> {
  return Promise.all(
    branchNames.map((name) => deleteBranch(repositoryPath, name, force))
  );
}
