import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import type * as gitOperations from '../src/git-operations.js';
import type * as githubApi from '../src/github-api.js';
import type * as inputsModule from '../src/inputs.js';
import type * as nixPrefetch from '../src/nix-prefetch.js';

const mockSetFailed = jest.fn<(message: string) => void>();
const mockParseInputs = jest.fn<typeof inputsModule.parseInputs>();
const mockCloneRepository = jest.fn<typeof gitOperations.cloneRepository>();
const mockCreateBranch = jest.fn<typeof gitOperations.createBranch>();
const mockCommitAndPush = jest.fn<typeof gitOperations.commitAndPush>();
const mockFetchHash = jest.fn<typeof nixPrefetch.fetchHash>();
const mockRefreshVendorHash = jest.fn<typeof nixPrefetch.refreshVendorHash>();
const mockCreateOrUpdatePR = jest.fn<typeof githubApi.createOrUpdatePR>();

jest.unstable_mockModule('@actions/core', () => ({
  setFailed: mockSetFailed,
  setOutput: jest.fn(),
  info: jest.fn(),
  debug: jest.fn(),
}));
jest.unstable_mockModule('../src/inputs.js', () => ({ parseInputs: mockParseInputs }));
jest.unstable_mockModule('../src/git-operations.js', () => ({
  cloneRepository: mockCloneRepository,
  createBranch: mockCreateBranch,
  commitAndPush: mockCommitAndPush,
  cleanupRepository: jest.fn(),
}));
jest.unstable_mockModule('../src/nix-prefetch.js', () => ({
  fetchHash: mockFetchHash,
  refreshVendorHash: mockRefreshVendorHash,
}));
jest.unstable_mockModule('../src/github-api.js', () => ({
  createOrUpdatePR: mockCreateOrUpdatePR,
}));

const { run } = await import('../src/main.js');

/**
 * Builds a minimal package file.
 *
 * @param extra - Additional attributes to include
 * @returns Nix file content
 */
function nixFile(extra = ''): string {
  return `{
  version = "1.0.0";
  owner = "owner";
  repo = "my-package";
  rev = "v\${version}";
  hash = "sha256-OLD=";
  ${extra}
}
`;
}

describe('run', () => {
  const vendorHash = 'vendorHash = "sha256-VENDOR=";';
  let repoPath: string;
  let nixFilePath: string;

  beforeEach(async () => {
    jest.resetAllMocks();
    repoPath = await fs.mkdtemp(path.join(os.tmpdir(), 'run-test-'));
    nixFilePath = path.join(repoPath, 'pkgs', 'my-package', 'default.nix');
    await fs.mkdir(path.dirname(nixFilePath), { recursive: true });

    mockParseInputs.mockReturnValue({
      packageName: 'my-package',
      version: 'v2.0.0',
      targetRepo: 'owner/nixpkgs',
      githubToken: 'token',
      baseBranch: 'develop',
    });
    mockCloneRepository.mockResolvedValue(repoPath);
    mockFetchHash.mockResolvedValue('sha256-NEW=');
    mockCreateOrUpdatePR.mockResolvedValue({ url: 'url', number: 1, created: true });
  });

  afterEach(async () => {
    await fs.rm(repoPath, { recursive: true, force: true });
  });

  it('updates the package file from the base branch, not the default branch', async () => {
    await fs.writeFile(nixFilePath, nixFile('# default branch'));
    mockCreateBranch.mockImplementation(async () => {
      await fs.writeFile(nixFilePath, nixFile('# base branch'));
    });

    await run();

    expect(mockSetFailed).not.toHaveBeenCalled();
    expect(mockCreateBranch).toHaveBeenCalledWith(repoPath, 'chore/my-package', 'develop');
    const content = await fs.readFile(nixFilePath, 'utf-8');
    expect(content).toContain('# base branch');
    expect(content).toContain('version = "2.0.0"');
    expect(content).toContain('hash = "sha256-NEW="');
  });

  it('recalculates vendorHash on the bumped file', async () => {
    await fs.writeFile(nixFilePath, nixFile(vendorHash));
    let contentSeen = '';
    mockRefreshVendorHash.mockImplementation(async () => {
      contentSeen = await fs.readFile(nixFilePath, 'utf-8');
      return true;
    });

    await run();

    expect(mockSetFailed).not.toHaveBeenCalled();
    expect(mockRefreshVendorHash).toHaveBeenCalledWith(repoPath, nixFilePath, 'my-package');
    expect(contentSeen).toContain('version = "2.0.0"');
    expect(contentSeen).toContain('hash = "sha256-NEW="');
  });

  it.each([true, false])(
    'commits and opens the PR when the vendorHash result is %s',
    async (vendorHashUpdated) => {
      await fs.writeFile(nixFilePath, nixFile(vendorHash));
      mockRefreshVendorHash.mockResolvedValue(vendorHashUpdated);

      await run();

      expect(mockSetFailed).not.toHaveBeenCalled();
      const commitMessage = mockCommitAndPush.mock.calls[0]?.[2] ?? '';
      expect(commitMessage.includes('Recalculated vendorHash')).toBe(vendorHashUpdated);
      expect(mockCreateOrUpdatePR.mock.calls[0]?.[6]).toEqual({
        hasVendorHash: true,
        vendorHashUpdated,
        revUsesVersion: true,
      });
    }
  );

  it('skips the recalculation for packages without vendorHash', async () => {
    await fs.writeFile(nixFilePath, nixFile());

    await run();

    expect(mockSetFailed).not.toHaveBeenCalled();
    expect(mockRefreshVendorHash).not.toHaveBeenCalled();
    expect(mockCreateOrUpdatePR.mock.calls[0]?.[6]).toEqual({
      hasVendorHash: false,
      vendorHashUpdated: false,
      revUsesVersion: true,
    });
  });
});
