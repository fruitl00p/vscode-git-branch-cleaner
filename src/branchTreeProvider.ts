import * as vscode from 'vscode';
import type { RepositoryBranches } from './types';
import { getConfig, filterDeletableBranches } from './config';

export type TreeItem = RepositoryNode | BranchNode;

export class RepositoryNode extends vscode.TreeItem {
  public readonly branches: BranchNode[] = [];

  constructor(
    public readonly repositoryPath: string,
    public readonly repositoryName: string,
    public readonly currentBranch: string,
  ) {
    super(repositoryName, vscode.TreeItemCollapsibleState.Expanded);
    this.description = `on ${currentBranch}`;
    this.iconPath = new vscode.ThemeIcon('repo');
    this.contextValue = 'repository';
  }
}

function branchDescription(isMerged: boolean, isGone: boolean): string {
  if (isGone && isMerged) return 'merged, remote gone';
  if (isGone) return 'remote gone';
  if (isMerged) return 'merged';
  return 'unmerged';
}

function branchIcon(isMerged: boolean, isGone: boolean): vscode.ThemeIcon {
  if (isGone) return new vscode.ThemeIcon('cloud-offline');
  if (isMerged) return new vscode.ThemeIcon('git-merge');
  return new vscode.ThemeIcon('git-branch');
}

export class BranchNode extends vscode.TreeItem {
  constructor(
    public readonly branchName: string,
    public readonly isMerged: boolean,
    public readonly isGone: boolean,
    public readonly repositoryPath: string,
    public readonly repositoryName: string,
    initialChecked: boolean,
  ) {
    super(branchName, vscode.TreeItemCollapsibleState.None);
    this.description = branchDescription(isMerged, isGone);
    this.iconPath = branchIcon(isMerged, isGone);
    this.contextValue = 'branch';
    this.checkboxState = initialChecked
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
  }

  get isStale(): boolean {
    return this.isMerged || this.isGone;
  }
}

export class BranchTreeProvider implements vscode.TreeDataProvider<TreeItem> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<TreeItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private repositories: RepositoryNode[] = [];
  private flatMode = false;

  setData(allRepoBranches: RepositoryBranches[]): void {
    const config = getConfig();
    this.repositories = allRepoBranches.map((repo) => {
      const repoNode = new RepositoryNode(repo.repositoryPath, repo.repositoryName, repo.currentBranch);
      const deletable = filterDeletableBranches(repo.branches, config);

      for (const branch of deletable) {
        const shouldAutoCheck = config.autoCheckMerged && (branch.isMerged || branch.isGone);
        repoNode.branches.push(
          new BranchNode(
            branch.name, branch.isMerged, branch.isGone,
            repo.repositoryPath, repo.repositoryName, shouldAutoCheck,
          )
        );
      }
      return repoNode;
    });

    this.flatMode = this.repositories.length === 1;
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: TreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: TreeItem): TreeItem[] {
    if (!element) {
      return this.flatMode
        ? this.repositories[0]?.branches ?? []
        : this.repositories;
    }
    if (element instanceof RepositoryNode) return element.branches;
    return [];
  }

  getParent(element: TreeItem): TreeItem | undefined {
    if (element instanceof BranchNode && !this.flatMode) {
      return this.repositories.find((r) => r.repositoryPath === element.repositoryPath);
    }
    return undefined;
  }

  private allBranches(): BranchNode[] {
    return this.repositories.flatMap((r) => r.branches);
  }

  getCheckedBranches(): Map<string, string[]> {
    const result = new Map<string, string[]>();
    for (const repo of this.repositories) {
      const checked = repo.branches
        .filter((b) => b.checkboxState === vscode.TreeItemCheckboxState.Checked)
        .map((b) => b.branchName);
      if (checked.length > 0) {
        result.set(repo.repositoryPath, checked);
      }
    }
    return result;
  }

  selectAllStale(): void {
    for (const branch of this.allBranches()) {
      branch.checkboxState = branch.isStale
        ? vscode.TreeItemCheckboxState.Checked
        : vscode.TreeItemCheckboxState.Unchecked;
    }
    this._onDidChangeTreeData.fire();
  }

  deselectAll(): void {
    for (const branch of this.allBranches()) {
      branch.checkboxState = vscode.TreeItemCheckboxState.Unchecked;
    }
    this._onDidChangeTreeData.fire();
  }

  get isEmpty(): boolean {
    return this.allBranches().length === 0;
  }

  get totalBranches(): number {
    return this.allBranches().length;
  }
}
