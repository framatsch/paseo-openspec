# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-11-27

### Added

- [client] Read-only OpenSpec viewer screen (`Overview`, `Specs`, `Changes`, `Archive`, `Timeline`, `Graph`, `Validation`), sidebar entry, Command Center item, project/workspace/label filters, and interactive zoomable dependency graph.
- [server] Workspace OpenSpec scanner, lossless spec/delta/tasks parser with coverage verification, path-traversal-safe readers, git history date resolution, `openspec validate --all --json` wrapper, and debounced file watcher.
- [shared] Zod RPC/subscription contracts and deterministic force-directed graph and collision layout helpers.

[unreleased]: https://github.com/framatsch/paseo-openspec/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/framatsch/paseo-openspec/releases/tag/v0.1.0
