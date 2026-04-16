import * as vscode from 'vscode';
import { BranchTreeProvider } from './branchTreeProvider';
import { loadAllRepositoryBranches } from './repoDiscovery';
import type { RepoScanResult } from './repoDiscovery';
import { deleteBranches } from './gitService';
import { getConfig } from './config';
import { openSettingsDialog } from './settingsDialog';
import type { DeleteResult } from './types';

const CHANNEL_NAME = 'Git Branch Cleaner';

let treeProvider: BranchTreeProvider;
let outputChannel: vscode.OutputChannel;
let refreshInProgress = false;

export function activate(context: vscode.ExtensionContext) {
  treeProvider = new BranchTreeProvider();
  outputChannel = vscode.window.createOutputChannel(CHANNEL_NAME);

  const treeView = vscode.window.createTreeView('gitBranchCleaner.branchTree', {
    treeDataProvider: treeProvider,
    canSelectMany: true,
  });

  treeView.onDidChangeCheckboxState((event) => {
    for (const [item, state] of event.items) {
      item.checkboxState = state;
    }
  });

  context.subscriptions.push(
    treeView,
    outputChannel,
    vscode.commands.registerCommand('gitBranchCleaner.openView', () => refresh()),
    vscode.commands.registerCommand('gitBranchCleaner.refresh', () => refresh()),
    vscode.commands.registerCommand('gitBranchCleaner.deleteSelected', () => deleteSelected()),
    vscode.commands.registerCommand('gitBranchCleaner.selectAllMerged', () => treeProvider.selectAllStale()),
    vscode.commands.registerCommand('gitBranchCleaner.deselectAll', () => treeProvider.deselectAll()),
    vscode.commands.registerCommand('gitBranchCleaner.openSettings', () => handleSettingsChange()),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('gitBranchCleaner') && !refreshInProgress) {
        refresh();
      }
    }),
  );

  refresh();
}

async function handleSettingsChange(): Promise<void> {
  refreshInProgress = true;
  try {
    const changed = await openSettingsDialog();
    if (changed) await refresh();
  } finally {
    refreshInProgress = false;
  }
}

async function showLogsOnAction(
  messageFn: typeof vscode.window.showErrorMessage,
  message: string,
): Promise<void> {
  const action = await messageFn(message, 'Show Logs');
  if (action === 'Show Logs') outputChannel.show();
}

async function refresh(): Promise<void> {
  let scanResult: RepoScanResult;

  try {
    scanResult = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Scanning branches...' },
      () => loadAllRepositoryBranches(),
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    outputChannel.appendLine(`[scan] Unexpected error: ${message}`);
    showLogsOnAction(vscode.window.showErrorMessage, `Git Branch Cleaner: scan failed — ${message}`);
    return;
  }

  const { succeeded, failed } = scanResult;
  treeProvider.setData(succeeded);

  if (failed.length > 0) {
    outputChannel.appendLine(`[scan] Failed to read repositories:`);
    for (const f of failed) {
      outputChannel.appendLine(`  ${f.path}: ${f.error}`);
    }
  }

  const failedNote = failed.length > 0
    ? ` (${failed.length} repositor${failed.length === 1 ? 'y' : 'ies'} failed to scan)`
    : '';

  if (succeeded.length === 0 && failed.length > 0) {
    showLogsOnAction(
      vscode.window.showErrorMessage,
      `Git Branch Cleaner: failed to scan ${failed.length} repositor${failed.length === 1 ? 'y' : 'ies'}.`,
    );
  } else if (succeeded.length === 0 && failed.length === 0) {
    vscode.window.showInformationMessage('Git Branch Cleaner: no Git repositories found in this workspace.');
  } else if (treeProvider.isEmpty) {
    vscode.window.showInformationMessage(`Git Branch Cleaner: all branches are clean, nothing to delete.${failedNote}`);
  } else {
    const msg = `Git Branch Cleaner: found ${treeProvider.totalBranches} deletable branch${treeProvider.totalBranches === 1 ? '' : 'es'} across ${succeeded.length} repositor${succeeded.length === 1 ? 'y' : 'ies'}.${failedNote}`;
    if (failed.length > 0) {
      showLogsOnAction(vscode.window.showWarningMessage, msg);
    } else {
      vscode.window.showInformationMessage(msg);
    }
  }
}

function pluralBranch(count: number): string {
  return `${count} branch${count === 1 ? '' : 'es'}`;
}

async function deleteSelected(): Promise<void> {
  const checkedByRepo = treeProvider.getCheckedBranches();
  if (checkedByRepo.size === 0) {
    vscode.window.showWarningMessage('Git Branch Cleaner: no branches selected for deletion.');
    return;
  }

  const totalCount = [...checkedByRepo.values()].reduce((sum, branches) => sum + branches.length, 0);
  const repoCount = checkedByRepo.size;
  const config = getConfig();

  if (config.confirmBeforeDelete) {
    const answer = await vscode.window.showWarningMessage(
      `Delete ${pluralBranch(totalCount)} across ${repoCount} repositor${repoCount === 1 ? 'y' : 'ies'}?`,
      { modal: true },
      'Delete',
    );
    if (answer !== 'Delete') return;
  }

  let allResults: DeleteResult[];

  try {
    allResults = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Deleting branches...' },
      async () => {
        const results: DeleteResult[] = [];
        for (const [repoPath, branches] of checkedByRepo) {
          const batch = await deleteBranches(repoPath, branches, config.forceDeleteUnmerged);
          results.push(...batch);
        }
        return results;
      },
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    outputChannel.appendLine(`[delete] Unexpected error: ${message}`);
    showLogsOnAction(vscode.window.showErrorMessage, `Git Branch Cleaner: deletion failed — ${message}`);
    return;
  }

  const succeeded = allResults.filter((r) => r.success);
  const failed = allResults.filter((r) => !r.success);

  if (failed.length > 0) {
    outputChannel.appendLine(`[delete] Failed to delete ${failed.length} branch(es):`);
    for (const f of failed) {
      outputChannel.appendLine(`  ${f.branch}: ${f.error ?? 'unknown error'}`);
    }
  }

  if (succeeded.length > 0 && failed.length === 0) {
    vscode.window.showInformationMessage(
      `Git Branch Cleaner: successfully deleted ${pluralBranch(succeeded.length)}.`,
    );
  } else if (succeeded.length > 0 && failed.length > 0) {
    showLogsOnAction(
      vscode.window.showWarningMessage,
      `Git Branch Cleaner: deleted ${pluralBranch(succeeded.length)}, but ${pluralBranch(failed.length)} failed.`,
    );
  } else {
    showLogsOnAction(
      vscode.window.showErrorMessage,
      `Git Branch Cleaner: all ${pluralBranch(failed.length)} failed to delete.`,
    );
  }

  await refresh();
}

export function deactivate() {
  outputChannel?.dispose();
}
