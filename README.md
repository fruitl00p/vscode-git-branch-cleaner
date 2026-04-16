# Git Branch Cleaner for VS Code

Discover and delete stale local git branches across **all repositories** in your workspace; with a single click.

![VS Code Marketplace](https://img.shields.io/badge/VS%20Code-Marketplace-blue)
![License: MIT](https://img.shields.io/badge/License-MIT-green)

## Features

- **Multi-repository support** - scans every git repository in your workspace and groups branches by repo in a tree view. With a single repo, the tree is flat (no nesting) for a cleaner look
- **Stale branch detection** - identifies branches that are merged into HEAD *or* whose remote tracking branch has been deleted (`[gone]`), catching squash-merge and rebase-merge workflows too
- **Protected branches** - configurable list of branch names and glob patterns that are never shown (e.g. `main`, `master`, `release/*`)
- **Safe by default** - uses `git branch -d` (safe delete) unless you explicitly enable force delete for unmerged branches
- **Checkbox tree** - check/uncheck individual branches, or use "Select All Stale" / "Deselect All" for bulk operations
- **Quick settings** - gear icon in the view title bar opens an interactive settings dialog to toggle options and manage protected branches without leaving the view
- **Clear notifications** - shows scan results, deletion outcomes, and errors with a "Show Logs" action for detailed diagnostics
- **Confirmation dialog** - shows a summary before deleting anything (can be disabled in settings)

## Usage

1. Open the **Git Branch Cleaner** view in the activity bar (branch icon)
2. The tree shows all deletable branches grouped by repository
3. Stale branches (merged or remote gone) are pre-checked; active branches are unchecked
4. Toggle checkboxes to select which branches to delete
5. Click the trash icon in the view title bar (or run **Git Branch Cleaner: Delete Selected Branches** from the command palette)
6. Confirm deletion in the dialog
7. A notification shows the result - successes, failures, or a "Show Logs" link for details

### Commands

| Command | Description |
|---------|-------------|
| `Git Branch Cleaner: Delete Old Branches` | Open the branch cleaner view and scan repositories |
| `Git Branch Cleaner: Refresh` | Re-scan all repositories |
| `Git Branch Cleaner: Delete Selected Branches` | Delete all checked branches |
| `Git Branch Cleaner: Select All Stale` | Check all merged / remote-gone branches, uncheck all others |
| `Git Branch Cleaner: Deselect All` | Uncheck everything |
| `Git Branch Cleaner: Settings` | Open the quick settings dialog |

## Configuration

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `gitBranchCleaner.protectedBranches` | `string[]` | `["main", "master", "develop", "release"]` | Branch names that are never shown for deletion |
| `gitBranchCleaner.protectedPatterns` | `string[]` | `["release/*", "hotfix/*"]` | Glob patterns for branches that are never shown |
| `gitBranchCleaner.autoCheckMerged` | `boolean` | `true` | Pre-select stale branches (merged or remote gone) for deletion |
| `gitBranchCleaner.confirmBeforeDelete` | `boolean` | `true` | Show confirmation before deleting |
| `gitBranchCleaner.forceDeleteUnmerged` | `boolean` | `false` | Use `git branch -D` (force) for unmerged branches |

## Development

```bash
# Install dependencies
npm install

# Compile
npm run compile

# Watch mode
npm run watch

# Run tests
npm test

# Run tests with coverage
npm run test:coverage

# Lint
npm run lint
```

### Running in VS Code

1. Open this folder in VS Code
2. Press `F5` to launch the Extension Development Host
3. The "Git Branch Cleaner" view appears in the activity bar

## Acknowledgements

This extension is inspired by the [Git Branch Cleaner plugin for IntelliJ IDEA](https://github.com/PavlikPolivka/gitcleaner) by [Pavel Polivka](https://github.com/PavlikPolivka). The IntelliJ plugin provides the same branch cleanup workflow for JetBrains IDEs.

This VS Code extension was built from scratch to bring similar functionality to VS Code and Cursor, with additions like multi-repository support, `[gone]` remote detection, configurable branch protection patterns, and a tree view with checkboxes.

## License

[MIT](LICENSE)
