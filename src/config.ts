import * as vscode from 'vscode';
import { minimatch } from 'minimatch';
import type { BranchInfo } from './types';

export interface CleanerConfig {
  readonly protectedBranches: string[];
  readonly protectedPatterns: string[];
  readonly autoCheckMerged: boolean;
  readonly confirmBeforeDelete: boolean;
  readonly forceDeleteUnmerged: boolean;
}

export function getConfig(): CleanerConfig {
  const config = vscode.workspace.getConfiguration('gitBranchCleaner');
  return {
    protectedBranches: config.get<string[]>('protectedBranches', ['main', 'master', 'develop', 'release']),
    protectedPatterns: config.get<string[]>('protectedPatterns', ['release/*', 'hotfix/*']),
    autoCheckMerged: config.get<boolean>('autoCheckMerged', true),
    confirmBeforeDelete: config.get<boolean>('confirmBeforeDelete', true),
    forceDeleteUnmerged: config.get<boolean>('forceDeleteUnmerged', false),
  };
}

export function isProtectedBranch(branchName: string, config: CleanerConfig): boolean {
  if (config.protectedBranches.includes(branchName)) return true;
  return config.protectedPatterns.some((pattern) => minimatch(branchName, pattern));
}

export function filterDeletableBranches(branches: BranchInfo[], config: CleanerConfig): BranchInfo[] {
  return branches.filter(
    (branch) => !branch.isHead && !isProtectedBranch(branch.name, config)
  );
}
