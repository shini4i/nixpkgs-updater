# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.0] - 2026-12-16

### Added

- Recalculate `vendorHash` for `buildGoModule` packages. If this fails, the pull request is still opened with manual update instructions.

### Fixed

- Read and update the package from the configured `base-branch` instead of the repository's default branch.
- Update an existing pull request when a newer version is released, instead of failing with a "stale info" push error.

[Unreleased]: https://github.com/shini4i/nixpkgs-updater/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/shini4i/nixpkgs-updater/compare/v1.0.3...v1.1.0
