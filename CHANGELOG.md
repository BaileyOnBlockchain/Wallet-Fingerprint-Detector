# Changelog

All notable changes to this project will be documented here.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
This project uses [Semantic Versioning](https://semver.org/).

---

## [1.0.0] — 2025-05-14

### Added
- `analyze` command — full fingerprint report for a single address
- `batch` command — analyze multiple addresses in sequence
- `compare` command — side-by-side classifier score comparison
- `--chain ethereum | base | both` flag for cross-chain analysis
- `--json` flag for machine-readable output
- `--export <file>` flag to save plain-text report
- Five classifier modules: BOT, WHALE, DEV, RUGGER, DEGEN
- Suspicion Index (0–100) combining rugger + bot scores
- Sophistication Index (0–100) combining whale + dev scores
- In-memory session cache to deduplicate Etherscan API calls
- Rate limiter with 200ms spacing + exponential backoff on 429
- Hardcoded known-contract registry (Tornado Cash, Uniswap routers, Flashbots, bridges, multisig factories)
- Full TypeScript strict mode, JSDoc on all public functions
- `.env.example` with free public RPC defaults
