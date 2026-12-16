import { jest, describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import * as realExec from '@actions/exec';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const BRANCH = 'chore/package';
const TOKEN = 'dummy';

let gitEnv: Record<string, string> = {};

// Jest sandboxes process.env, so spawned processes only see an explicitly passed env.
jest.unstable_mockModule('@actions/exec', () => ({
  exec: (command: string, args?: string[], options?: realExec.ExecOptions): Promise<number> =>
    realExec.exec(command, args, { ...options, env: gitEnv }),
  getExecOutput: (
    command: string,
    args?: string[],
    options?: realExec.ExecOptions
  ): Promise<realExec.ExecOutput> =>
    realExec.getExecOutput(command, args, { ...options, env: gitEnv }),
}));

const { cloneRepository, createBranch, commitAndPush, cleanupRepository } =
  await import('../src/git-operations.js');

/**
 * Runs git in the given directory and returns its trimmed stdout.
 *
 * @param cwd - Directory to run git in
 * @param args - Arguments passed to git
 * @returns Trimmed stdout
 */
function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, env: gitEnv, encoding: 'utf-8', stdio: 'pipe' }).trim();
}

describe('git operations against a real repository', () => {
  let root: string;
  let remote: string;
  let clones: string[];

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'nixpkgs-updater-test-'));
    remote = path.join(root, 'owner', 'repo.git');
    clones = [];

    // Redirects the GitHub clone URL to the local repository. file:// is required:
    // git ignores --depth for plain paths.
    gitEnv = {
      PATH: process.env.PATH ?? '',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_SYSTEM: '/dev/null',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: `url.file://${root}/.insteadOf`,
      GIT_CONFIG_VALUE_0: `https://x-access-token:${TOKEN}@github.com/`,
    };

    fs.mkdirSync(remote, { recursive: true });
    git(remote, 'init', '-q', '--bare', '-b', 'main');

    const seed = path.join(root, 'seed');
    git(root, 'clone', '-q', `file://${remote}`, seed);
    git(seed, 'config', 'user.name', 'test');
    git(seed, 'config', 'user.email', 'test@example.com');
    fs.writeFileSync(path.join(seed, 'version'), '1.0.0');
    git(seed, 'add', '-A');
    git(seed, 'commit', '-q', '-m', 'initial');
    git(seed, 'push', '-q', 'origin', 'main');
  });

  afterEach(async () => {
    await Promise.all(clones.map(cleanupRepository));
    fs.rmSync(root, { recursive: true, force: true });
  });

  /**
   * Clones the remote and prepares the update branch with a new version.
   *
   * @param version - Content written to the version file
   * @returns Path to the clone
   */
  async function prepareUpdate(version: string): Promise<string> {
    const repoPath = await cloneRepository('owner/repo', TOKEN);
    clones.push(repoPath);
    fs.writeFileSync(path.join(repoPath, 'version'), version);
    await createBranch(repoPath, BRANCH);
    return repoPath;
  }

  it('creates the update branch when it does not exist remotely', async () => {
    await commitAndPush(await prepareUpdate('1.1.0'), BRANCH, 'bump');

    expect(git(remote, 'show', `${BRANCH}:version`)).toBe('1.1.0');
  });

  it('replaces an update branch left by an earlier release', async () => {
    await commitAndPush(await prepareUpdate('1.1.0'), BRANCH, 'bump');
    await commitAndPush(await prepareUpdate('1.1.1'), BRANCH, 'bump');

    expect(git(remote, 'show', `${BRANCH}:version`)).toBe('1.1.1');
    expect(git(remote, 'rev-list', '--count', `main..${BRANCH}`)).toBe('1');
  });

  it('refuses to overwrite an update branch that moved after it was fetched', async () => {
    await commitAndPush(await prepareUpdate('1.1.0'), BRANCH, 'bump');
    const late = await prepareUpdate('1.1.1');

    const rival = path.join(root, 'seed');
    git(rival, 'commit', '-q', '--allow-empty', '-m', 'manual');
    git(rival, 'push', '-q', '--force', 'origin', `HEAD:${BRANCH}`);

    await expect(commitAndPush(late, BRANCH, 'bump')).rejects.toThrow(/stale info/);
    expect(git(remote, 'log', '-1', '--format=%s', BRANCH)).toBe('manual');
  });
});
