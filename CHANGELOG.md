# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed
- **release:** keep ghcr.io login active for SLSA OCI provenance attestation (#108)

### Security
- **security:** add SECURITY.md, CODEOWNERS, Dependabot, and SLSA/Cosign release attestations (#95)

## [v0.53.0] - 2026-12-30

### Added
- **servers:** add 1-click remote XGPU Desktop upgrade and always-available agent upgrade actions (#94)

## [v0.52.2] - 2026-12-30

### Fixed
- **tokens:** raise PAT scope limit to 128 and add Select all / Read-only / Clear & per-group toggles (#93)

## [v0.52.1] - 2026-12-30

### Other
- **license:** relicense to GNU AGPL-3.0 (#92)

## [v0.52.0] - 2026-12-30

### Added
- **plugins:** 1-click zero-config plugin install with auto-detected service URL and auto-enable (#91)

## [v0.51.0] - 2026-12-30

### Added
- **plugins:** major plugin UI/UX overhaul (smart forms, chip arrays, model picker, collapsible advanced, clickable inspect, rich diff/task cards) (#90)

## [v0.50.1] - 2026-12-30

### Fixed
- **tokens:** expose plugins:admin and installed plugin scopes in New Access Token form (#89)

## [v0.50.0] - 2026-12-30

### Added
- **3d:** COLMAP .ply point cloud & .splat Gaussian splatting WebGL viewer (#88)

## [v0.49.0] - 2026-12-29

### Added
- **core:** Auto-Optimizer GPU Profiler UI & Eval Arena (LLM-as-a-Judge) modal (#86)

## [v0.48.2] - 2026-12-29

### Fixed
- **e2e:** disambiguate New Pipeline button locator with .first() (#87)

## [v0.48.1] - 2026-12-29

### Other
- **e2e:** Playwright E2E suite for Wave 1 & Wave 2 Core Complete features (#85)

## [v0.48.0] - 2026-12-29

### Added
- **core:** agent self-upgrade UI, COLMAP tool install, webhooks panel, audio/embeddings similarity & 1-click image gen (#84)

## [v0.47.0] - 2026-12-29

### Added
- **ui:** storage quota/cleanup modal, OpenAI API & keys tab, multi-step pipelines view & download stage progress (#82)

### Fixed
- **ui:** avoid duplicate submit form in project QuotasSection (#83)

## [v0.46.0] - 2026-12-29

### Added
- **ui:** segregate AI models by family (LLM, dLLM, LNN, SSM, VLM, Diffusion, Audio, Embedding) & use case (#81)

## [v0.45.0] - 2026-12-29

### Added
- **ui:** kebab row actions menu, storage usage bars & per-row sizes, gated Render button & Three.js 3D viewer (#79)

### Fixed
- **ui:** reposition RowActionsMenu on scroll/immediate open & update experiments E2E selector (#80)

## [v0.44.0] - 2026-12-29

### Added
- **ui:** inline image/video gallery in FileListing & workload/capability polish (#78)

## [v0.43.0] - 2026-12-29

### Added
- **mlops:** Speculative Decoding UI, hard Evaluation Gate policy & Model Card editor (#77)

## [v0.42.0] - 2026-12-29

### Added
- **mlops:** Compute Pool grouping, working Metrics/Manifest/Clone, Model Registry deploy & llama-cpp UI (#76)

## [v0.41.0] - 2026-12-29

### Added
- **experiments,registry:** DRY ResourceList standardization, Grafana-style interactive charts, clean labels & Node/GPU grouping (#75)

## [v0.40.0] - 2026-12-29

### Added
- **experiments,serving:** server-backed Experiments list, multi-run overlay charts & Stress Test tab (#73)

### Fixed
- **experiments:** restore .create-button & .element-details classes for dashboard styling and E2E (#74)

## [v0.39.0] - 2026-12-29

### Added
- **serving:** display tok/s, TTFT, token usage, VRAM & throughput summary cards (#72)

## [v0.38.0] - 2026-12-29

### Added
- **pools:** split network fabrics by pool vs standalone, add pool merge/eject & upgraded pools dashboard (#71)

## [v0.37.0] - 2026-12-28

### Added
- **servers:** merge new fabric nodes into existing Compute Pool + auto-merge option (#70)

## [v0.36.0] - 2026-12-28

### Added
- **servers:** create Compute Pool directly from Detected Networks / Distributed Fabrics (#69)

## [v0.35.0] - 2026-12-21

### Added
- **servers:** add remote Blender & FFmpeg tool installation to Provision modal (#68)

## [v0.34.0] - 2026-12-21

### Added
- **servers:** checkbox editor for AI/Render node capabilities (#67)
