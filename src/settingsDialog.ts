import * as vscode from 'vscode';
import { getConfig } from './config';

interface SettingsQuickPickItem extends vscode.QuickPickItem {
  settingKey: string;
  kind: vscode.QuickPickItemKind.Default;
}

export async function openSettingsDialog(): Promise<boolean> {
  const config = getConfig();

  const items: SettingsQuickPickItem[] = [
    {
      label: `$(check) Auto-select merged branches: ${config.autoCheckMerged ? 'ON' : 'OFF'}`,
      description: 'Pre-check merged branches for deletion',
      settingKey: 'autoCheckMerged',
      kind: vscode.QuickPickItemKind.Default,
    },
    {
      label: `$(warning) Confirm before delete: ${config.confirmBeforeDelete ? 'ON' : 'OFF'}`,
      description: 'Show a confirmation dialog before deleting',
      settingKey: 'confirmBeforeDelete',
      kind: vscode.QuickPickItemKind.Default,
    },
    {
      label: `$(flame) Force delete unmerged: ${config.forceDeleteUnmerged ? 'ON' : 'OFF'}`,
      description: 'Use git branch -D instead of -d for unmerged branches',
      settingKey: 'forceDeleteUnmerged',
      kind: vscode.QuickPickItemKind.Default,
    },
    {
      label: `$(shield) Protected branches: ${config.protectedBranches.join(', ')}`,
      description: 'Branch names that are never shown',
      settingKey: 'protectedBranches',
      kind: vscode.QuickPickItemKind.Default,
    },
    {
      label: `$(regex) Protected patterns: ${config.protectedPatterns.join(', ')}`,
      description: 'Glob patterns for branches that are never shown',
      settingKey: 'protectedPatterns',
      kind: vscode.QuickPickItemKind.Default,
    },
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title: 'Git Branch Cleaner Settings',
    placeHolder: 'Select a setting to change',
  });

  if (!picked) return false;

  const wsConfig = vscode.workspace.getConfiguration('gitBranchCleaner');

  switch (picked.settingKey) {
    case 'autoCheckMerged':
    case 'confirmBeforeDelete':
    case 'forceDeleteUnmerged':
      return toggleBoolean(wsConfig, picked.settingKey);

    case 'protectedBranches':
      return editStringList(wsConfig, 'protectedBranches', 'Protected Branches', config.protectedBranches);

    case 'protectedPatterns':
      return editStringList(wsConfig, 'protectedPatterns', 'Protected Patterns', config.protectedPatterns);
  }

  return false;
}

async function toggleBoolean(
  config: vscode.WorkspaceConfiguration,
  key: string,
): Promise<boolean> {
  const current = config.get<boolean>(key, false);
  await config.update(key, !current, vscode.ConfigurationTarget.Global);
  return true;
}

async function editStringList(
  config: vscode.WorkspaceConfiguration,
  key: string,
  title: string,
  current: string[],
): Promise<boolean> {
  const addLabel = '$(add) Add new entry...';
  const items = [
    ...current.map((value) => ({
      label: value,
      description: '$(close) Click to remove',
    })),
    { label: addLabel, description: '' },
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title,
    placeHolder: 'Select an entry to remove, or add a new one',
  });

  if (!picked) return false;

  if (picked.label === addLabel) {
    const input = await vscode.window.showInputBox({
      title: `Add to ${title}`,
      prompt: 'Enter a branch name or glob pattern',
      placeHolder: 'e.g. staging or feature/*',
    });
    if (!input) return false;
    const updated = [...current, input.trim()];
    await config.update(key, updated, vscode.ConfigurationTarget.Global);
    return true;
  }

  const updated = current.filter((v) => v !== picked.label);
  await config.update(key, updated, vscode.ConfigurationTarget.Global);
  return true;
}
