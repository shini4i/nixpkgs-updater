/**
 * Fetches the SHA256 hash of a GitHub repository at a specific revision
 * using nix-prefetch-github.
 *
 * @param owner - GitHub repository owner
 * @param repo - GitHub repository name
 * @param rev - Git reference (tag, branch, or commit)
 * @returns The SHA256 hash in SRI format (sha256-XXXX)
 * @throws Error if nix-prefetch-github fails or returns invalid output
 *
 * @example
 * const hash = await fetchHash('shini4i', 'my-package', 'v1.0.0');
 * console.log(hash); // 'sha256-abc123...'
 */
export declare function fetchHash(owner: string, repo: string, rev: string): Promise<string>;
/**
 * Recalculates the vendorHash of a Go package with nix-update, which builds only
 * the package's Go modules. Expects version, rev and source hash to be updated already.
 *
 * A failure is reported as a warning and leaves the Nix file as it was, so the
 * version bump can still be proposed with a manual vendorHash step.
 *
 * @param repoPath - Path to the target repository, which must be a flake
 * @param nixFilePath - Path to the package's Nix file
 * @param packageName - Name of the package in the flake's `packages` output
 * @returns True if nix-update succeeded, false if vendorHash needs a manual check
 */
export declare function refreshVendorHash(repoPath: string, nixFilePath: string, packageName: string): Promise<boolean>;
