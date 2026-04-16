export interface BranchInfo {
  readonly name: string;
  readonly isMerged: boolean;
  readonly isGone: boolean;
  readonly isHead: boolean;
}

export interface RepositoryBranches {
  readonly repositoryPath: string;
  readonly repositoryName: string;
  readonly currentBranch: string;
  readonly branches: BranchInfo[];
}

export interface DeleteResult {
  readonly branch: string;
  readonly repositoryPath: string;
  readonly success: boolean;
  readonly error?: string;
}
