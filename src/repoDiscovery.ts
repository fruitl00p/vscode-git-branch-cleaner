import * as vscode from 'vscode';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type { RepositoryBranches } from './types';
import { getRepositoryBranches } from './gitService';

const execFileAsync = promisify(execFile);

interface GitExtensionApi {
  readonly repositories: Array<{ rootUri: vscode.Uri }>;
}

export interface RepoScanFailure {
  readonly path: string;
  readonly error: string;
}

export interface RepoScanResult {
  readonly succeeded: RepositoryBranches[];
  readonly failed: RepoScanFailure[];
}

async function getGitExtension(): Promise<GitExtensionApi | undefined> {
  const gitExtension = vscode.extensions.getExtension('vscode.git');
  if (!gitExtension) return undefined;

  const git = gitExtension.isActive
    ? gitExtension.exports
    : await gitExtension.activate();

  const api = git.getAPI(1);
  return api as GitExtensionApi;
}

async function isGitRepository(path: string): Promise<boolean> {
  try {
    await execFileAsync('git', ['rev-parse', '--is-inside-work-tree'], {
      cwd: path,
      timeout: 5_000,
    });
    return true;
  } catch {
    return false;
  }
}

export async function discoverRepositories(): Promise<string[]> {
  const api = await getGitExtension();
  if (api && api.repositories.length > 0) {
    return api.repositories.map((repo) => repo.rootUri.fsPath);
  }

  const folders = vscode.workspace.workspaceFolders;
  if (!folders) return [];

  const candidates = folders.map((folder) => folder.uri.fsPath);
  const checks = await Promise.all(
    candidates.map(async (path) => ({ path, isRepo: await isGitRepository(path) }))
  );
  return checks.filter((c) => c.isRepo).map((c) => c.path);
}

export async function loadAllRepositoryBranches(): Promise<RepoScanResult> {
  const paths = await discoverRepositories();
  const results = await Promise.allSettled(
    paths.map((path) => getRepositoryBranches(path))
  );

  const succeeded: RepositoryBranches[] = [];
  const failed: RepoScanFailure[] = [];

  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === 'fulfilled') {
      succeeded.push(result.value);
    } else {
      const reason = result.reason instanceof Error ? result.reason.message : String(result.reason);
      failed.push({ path: paths[i], error: reason });
    }
  }

  return { succeeded, failed };
}
