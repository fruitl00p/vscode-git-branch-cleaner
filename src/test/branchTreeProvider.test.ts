import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BranchInfo } from '../types';

vi.mock('vscode', () => {
  const TreeItemCheckboxState = { Unchecked: 0, Checked: 1 };
  const TreeItemCollapsibleState = { None: 0, Collapsed: 1, Expanded: 2 };

  class TreeItem {
    label: string;
    collapsibleState: number;
    description?: string;
    iconPath?: unknown;
    contextValue?: string;
    checkboxState?: number;
    constructor(label: string, collapsibleState?: number) {
      this.label = label;
      this.collapsibleState = collapsibleState ?? 0;
    }
  }

  class ThemeIcon {
    id: string;
    constructor(id: string) { this.id = id; }
  }

  class EventEmitter {
    private listeners: Array<(...args: unknown[]) => void> = [];
    event = (listener: (...args: unknown[]) => void) => { this.listeners.push(listener); };
    fire(...args: unknown[]) { this.listeners.forEach((l) => l(...args)); }
  }

  return {
    TreeItem,
    TreeItemCheckboxState,
    TreeItemCollapsibleState,
    ThemeIcon,
    EventEmitter,
    window: { createTreeView: vi.fn() },
    workspace: {
      getConfiguration: () => ({
        get: <T>(_key: string, defaultValue: T) => defaultValue,
      }),
    },
  };
});

const { BranchTreeProvider, RepositoryNode, BranchNode } = await import('../branchTreeProvider');

function makeRepo(name: string, branches: BranchInfo[]) {
  return {
    repositoryPath: `/repos/${name}`,
    repositoryName: name,
    currentBranch: 'main',
    branches,
  };
}

const featureOld: BranchInfo = { name: 'feature/old', isMerged: true, isGone: false, isHead: false };
const featureWip: BranchInfo = { name: 'feature/wip', isMerged: false, isGone: false, isHead: false };
const featureGone: BranchInfo = { name: 'feature/gone', isMerged: false, isGone: true, isHead: false };
const mainBranch: BranchInfo = { name: 'main', isMerged: true, isGone: false, isHead: true };

describe('BranchTreeProvider', () => {
  let provider: InstanceType<typeof BranchTreeProvider>;

  beforeEach(() => {
    provider = new BranchTreeProvider();
  });

  describe('flat mode (single repo)', () => {
    it('returns branches directly as root children', () => {
      provider.setData([makeRepo('my-app', [featureOld, featureWip])]);

      const roots = provider.getChildren();
      expect(roots).toHaveLength(2);
      expect(roots.every((r: unknown) => r instanceof BranchNode)).toBe(true);
    });

    it('getParent returns undefined in flat mode', () => {
      provider.setData([makeRepo('my-app', [featureOld])]);
      const branches = provider.getChildren();
      expect(provider.getParent(branches[0])).toBeUndefined();
    });
  });

  describe('tree mode (multiple repos)', () => {
    it('returns repository nodes as root children', () => {
      provider.setData([
        makeRepo('repo-a', [featureOld]),
        makeRepo('repo-b', [featureWip]),
      ]);

      const roots = provider.getChildren();
      expect(roots).toHaveLength(2);
      expect(roots.every((r: unknown) => r instanceof RepositoryNode)).toBe(true);
    });

    it('returns branches as children of repository nodes', () => {
      provider.setData([
        makeRepo('repo-a', [featureOld, featureWip]),
        makeRepo('repo-b', [featureGone]),
      ]);

      const repos = provider.getChildren();
      const repoBBranches = provider.getChildren(repos[1]);
      expect(repoBBranches).toHaveLength(1);
    });

    it('getParent returns the owning repository', () => {
      provider.setData([
        makeRepo('repo-a', [featureOld]),
        makeRepo('repo-b', [featureWip]),
      ]);

      const repos = provider.getChildren();
      const branchesA = provider.getChildren(repos[0]);
      const parent = provider.getParent(branchesA[0]);
      expect(parent).toBe(repos[0]);
    });
  });

  describe('isEmpty / totalBranches', () => {
    it('isEmpty when no repos', () => {
      provider.setData([]);
      expect(provider.isEmpty).toBe(true);
      expect(provider.totalBranches).toBe(0);
    });

    it('isEmpty when repos have only HEAD branch (filtered out by config)', () => {
      provider.setData([makeRepo('app', [mainBranch])]);
      expect(provider.isEmpty).toBe(true);
    });

    it('not empty when deletable branches exist', () => {
      provider.setData([makeRepo('app', [mainBranch, featureOld])]);
      expect(provider.isEmpty).toBe(false);
      expect(provider.totalBranches).toBe(1);
    });
  });

  describe('auto-check behavior', () => {
    it('auto-checks merged branches when autoCheckMerged is enabled', () => {
      provider.setData([makeRepo('app', [featureOld, featureWip])]);

      const branches = provider.getChildren() as InstanceType<typeof BranchNode>[];
      const old = branches.find((b) => b.branchName === 'feature/old');
      const wip = branches.find((b) => b.branchName === 'feature/wip');
      expect(old?.checkboxState).toBe(1); // Checked
      expect(wip?.checkboxState).toBe(0); // Unchecked
    });

    it('auto-checks gone branches', () => {
      provider.setData([makeRepo('app', [featureGone])]);

      const branches = provider.getChildren() as InstanceType<typeof BranchNode>[];
      expect(branches[0]?.checkboxState).toBe(1); // Checked
    });
  });

  describe('selectAllStale / deselectAll', () => {
    it('selectAllStale checks merged and gone, unchecks others', () => {
      provider.setData([makeRepo('app', [featureOld, featureWip, featureGone])]);

      provider.deselectAll();
      let branches = provider.getChildren() as InstanceType<typeof BranchNode>[];
      expect(branches.every((b) => b.checkboxState === 0)).toBe(true);

      provider.selectAllStale();
      branches = provider.getChildren() as InstanceType<typeof BranchNode>[];
      expect(branches.find((b) => b.branchName === 'feature/old')?.checkboxState).toBe(1);
      expect(branches.find((b) => b.branchName === 'feature/gone')?.checkboxState).toBe(1);
      expect(branches.find((b) => b.branchName === 'feature/wip')?.checkboxState).toBe(0);
    });

    it('deselectAll unchecks everything', () => {
      provider.setData([makeRepo('app', [featureOld, featureGone])]);

      provider.deselectAll();
      const branches = provider.getChildren() as InstanceType<typeof BranchNode>[];
      expect(branches.every((b) => b.checkboxState === 0)).toBe(true);
    });
  });

  describe('getCheckedBranches', () => {
    it('returns empty map when nothing checked', () => {
      provider.setData([makeRepo('app', [featureWip])]);
      const checked = provider.getCheckedBranches();
      expect(checked.size).toBe(0);
    });

    it('returns checked branches grouped by repo path', () => {
      provider.setData([makeRepo('app', [featureOld, featureWip, featureGone])]);

      const checked = provider.getCheckedBranches();
      const appBranches = checked.get('/repos/app');
      expect(appBranches).toBeDefined();
      expect(appBranches).toContain('feature/old');
      expect(appBranches).toContain('feature/gone');
      expect(appBranches).not.toContain('feature/wip');
    });
  });

  describe('getTreeItem', () => {
    it('returns the element itself', () => {
      provider.setData([makeRepo('app', [featureOld])]);
      const branches = provider.getChildren();
      expect(provider.getTreeItem(branches[0])).toBe(branches[0]);
    });
  });
});

describe('BranchNode', () => {
  it('shows correct description for merged + gone', () => {
    const node = new BranchNode('b', true, true, '/r', 'r', false);
    expect(node.description).toBe('merged, remote gone');
  });

  it('shows correct description for gone only', () => {
    const node = new BranchNode('b', false, true, '/r', 'r', false);
    expect(node.description).toBe('remote gone');
  });

  it('shows correct description for merged only', () => {
    const node = new BranchNode('b', true, false, '/r', 'r', false);
    expect(node.description).toBe('merged');
  });

  it('shows correct description for unmerged', () => {
    const node = new BranchNode('b', false, false, '/r', 'r', false);
    expect(node.description).toBe('unmerged');
  });

  it('isStale when merged or gone', () => {
    expect(new BranchNode('b', true, false, '/r', 'r', false).isStale).toBe(true);
    expect(new BranchNode('b', false, true, '/r', 'r', false).isStale).toBe(true);
    expect(new BranchNode('b', true, true, '/r', 'r', false).isStale).toBe(true);
    expect(new BranchNode('b', false, false, '/r', 'r', false).isStale).toBe(false);
  });
});
