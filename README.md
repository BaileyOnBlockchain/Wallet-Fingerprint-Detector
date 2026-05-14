# wallet-fingerprint-detector

> Classify EVM wallets by on-chain behavior — bots, whales, devs, rug pullers, and degens — in a single terminal command.

[![CI](https://github.com/BaileyOnBlockchain/Wallet-Fingerprint-Detector/actions/workflows/ci.yml/badge.svg)](https://github.com/BaileyOnBlockchain/Wallet-Fingerprint-Detector/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/wallet-fingerprint-detector)](https://www.npmjs.com/package/wallet-fingerprint-detector)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Node.js](https://img.shields.io/badge/node-%3E%3D18-brightgreen)
![Ethereum](https://img.shields.io/badge/chain-Ethereum-627EEA?logo=ethereum&logoColor=white)
![Base](https://img.shields.io/badge/chain-Base-0052FF?logo=coinbase&logoColor=white)
![OSINT](https://img.shields.io/badge/purpose-OSINT%20%2F%20Research-informational)

---

```
╔══════════════════════════════════════════════════════╗
║         WALLET FINGERPRINT REPORT                    ║
║         0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD  ║
╚══════════════════════════════════════════════════════╝

IDENTITY PROFILE
─────────────────
  Primary Type  : 🤖 BOT  [87% confidence]
  Secondary Type: 🎰 DEGEN [42% confidence]

  SUSPICION INDEX    : ████████░░ 79/100  HIGH
  SOPHISTICATION     : ███░░░░░░░ 31/100  BASIC

CHAIN ACTIVITY
─────────────────
  Chain          : Ethereum

  Ethereum
  Wallet Age    : 47d 3h
  Total Txs     : 1,842
  Contracts Made: 0
  Unique Tokens : 134
  ETH Balance   : 2.4100 ETH
  Avg Tx Value  : 0.1800 ETH

RISK FLAGS
─────────────────
  ⚠ Multiple txs in same block detected (43 instances)
  ⚠ Gas pricing pattern consistent with algorithmic trading
  ⚠ 0 failed transactions across 1,842 attempts (inhuman)
  ✓ No contract deployments
  ✓ No mixer interactions detected

RAW SIGNALS
─────────────────
  [BOT] same-block txs: 43 weight: 0.9 → 38.7 pts
  [BOT] avg burst speed: 1.3s weight: 0.8 → 24.0 pts
  [BOT] 0 failed txs across 1,842 attempts weight: 0.7 → 18.0 pts
  [DEGEN] unique tokens bought: 134 weight: 0.5 → 12.0 pts
```

---

## What is wallet fingerprinting?

Public blockchains record every transaction permanently. Wallet fingerprinting uses that history to infer *behavioral profiles* — how a wallet acts, not who owns it.

A high-frequency trader fires multiple transactions per block with uniform gas pricing. A whale moves large ETH amounts infrequently through institutional bridges. A rug puller follows a predictable lifecycle: deploy contract → collect ETH from many participants → large outbound transfer → go silent. These patterns are measurable.

This tool pulls transaction history from Etherscan and Basescan APIs, combines it with RPC-level balance and nonce data, and runs five weighted classifiers to produce a probabilistic profile. No heuristics are definitive — they are signals, not verdicts.

---

## Classifiers

| Classifier | What it detects | Weight |
|---|---|---|
| 🤖 **BOT / SNIPER** | Same-block txs, sub-3s burst windows, zero failure rate, algorithmic gas pricing, Flashbots interactions | HIGH |
| 🐳 **WHALE** | Balance >100 ETH, large single txs, institutional bridges, long-term token holds | HIGH |
| ⚙ **DEV** | Contract deployments, funded-then-deployed pattern, multisig factory interactions, early token interactor | MEDIUM-HIGH |
| 💀 **RUGGER** | Mixer/Tornado Cash interactions, deploy→collect→dump→silence lifecycle, LP removal, serial deployer | CRITICAL |
| 🎰 **DEGEN** | DEX aggregator swaps, >50 unique tokens, high failed tx rate, launch sniping, multi-chain activity | MEDIUM |

### Composite indices

- **Suspicion Index** `0–100` — rugger score × 0.6 + bot score × 0.4
- **Sophistication Index** `0–100` — whale score × 0.5 + dev score × 0.5

Rug puller signals are **always surfaced prominently** regardless of their contribution to the primary classification.

---

## Installation

**Requirements:** Node.js ≥ 18, free API keys from [Etherscan](https://etherscan.io/myapikey) and/or [Basescan](https://basescan.org/myapikey).

```bash
git clone https://github.com/BaileyOnBlockchain/Wallet-Fingerprint-Detector
cd wallet-fingerprint-detector
npm install
cp .env.example .env
```

Edit `.env`:

```env
ETHERSCAN_API_KEY=your_key_here
BASESCAN_API_KEY=your_key_here
ETH_RPC_URL=https://eth.llamarpc.com   # or your own endpoint
BASE_RPC_URL=https://mainnet.base.org
```

Build:

```bash
npm run build
```

---

## Usage

```bash
# Analyze on Ethereum mainnet (default)
node dist/index.js analyze 0xAddress

# Analyze on Base
node dist/index.js analyze 0xAddress --chain base

# Cross-chain analysis — fetches both Ethereum and Base in parallel
node dist/index.js analyze 0xAddress --chain both

# Machine-readable JSON output
node dist/index.js analyze 0xAddress --json

# Save plain-text report to file
node dist/index.js analyze 0xAddress --export report.txt

# Analyze multiple wallets in sequence
node dist/index.js batch 0xAddr1 0xAddr2 0xAddr3

# Side-by-side comparison of two wallets
node dist/index.js compare 0xAddr1 0xAddr2 --chain both
```

During development (no build step):

```bash
npm run dev -- analyze 0xAddress --chain base
```

---

## CLI reference

### `analyze <address>`

| Flag | Default | Description |
|---|---|---|
| `--chain` | `ethereum` | `ethereum` \| `base` \| `both` |
| `--json` | off | Output raw JSON instead of the formatted report |
| `--export <file>` | — | Write plain-text report to a file |

### `batch <address...>`

Analyzes each address sequentially. Accepts the same `--chain` and `--json` flags. Outputs a report per address, separated by a divider.

### `compare <address1> <address2>`

Runs full analysis on both addresses and renders a side-by-side comparison table after each individual report.

---

## JSON output schema

```jsonc
{
  "result": {
    "address": "0x...",
    "chains": ["ethereum"],
    "primaryType": "BOT",
    "primaryScore": 87,
    "primaryConfidence": "high",
    "secondaryType": "DEGEN",
    "secondaryScore": 42,
    "secondaryConfidence": "medium",
    "suspicionIndex": 79,
    "sophisticationIndex": 31,
    "chainStats": [{ "chain": "ethereum", "txCount": 1842, ... }],
    "riskFlags": ["same-block txs: 43", ...],
    "clearFlags": ["No contract deployments", ...],
    "allScores": { "BOT": {...}, "WHALE": {...}, ... },
    "timestamp": 1715000000000
  },
  "scoring": {
    "topSignals": [
      { "label": "same-block txs: 43", "category": "BOT", "points": 38.7, "weight": 0.9 },
      ...
    ],
    "suspicionLabel": "HIGH",
    "sophisticationLabel": "BASIC"
  }
}
```

---

## Architecture

```
src/
├── index.ts              CLI entry — commander.js, spinner, output routing
├── fetcher.ts            On-chain data: RPC (ethers.js) + block explorer API
│                           Rate limiting · retry logic · session cache
├── analyzer.ts           Orchestrator: runs all classifiers, builds FingerprintResult
├── scorer.ts             Scoring report: composite indices, top signal extraction
├── reporter.ts           Terminal renderer (chalk + cli-table3) + file export
├── utils.ts              Known contracts registry, shared helpers
└── classifiers/
    ├── bot.ts            BOT / SNIPER
    ├── whale.ts          WHALE
    ├── dev.ts            DEV
    ├── rugger.ts         RUGGER
    └── degen.ts          DEGEN
```

Each classifier is stateless — it receives `WalletData[]` (one entry per chain) and returns a `ClassifierResult` with a score (0–100), confidence level, and a list of `Signal` objects. The analyzer aggregates these and the reporter renders them.

Data flow:
```
CLI args
  └─> fetcher.ts  (RPC + API calls, cached)
        └─> analyzer.ts  (5 classifiers in parallel)
              └─> scorer.ts  (composite indices)
                    └─> reporter.ts  (terminal / JSON / file)
```

---

## Signal weights

| Weight range | Meaning |
|---|---|
| 0.9 – 1.0 | Near-definitive (e.g. mixer interaction, zero failures across 1000+ txs) |
| 0.7 – 0.89 | Strong behavioral indicator |
| 0.5 – 0.69 | Supporting signal, gains weight in combination |
| 0.3 – 0.49 | Weak, requires corroboration |

Category scores are capped at 100. The primary type is whichever classifier scores highest.

---

## Known contract registry

Hardcoded in [`src/utils.ts`](src/utils.ts):

- **Mixers:** Tornado Cash router + proxies (0.1 / 1 / 10 / 100 ETH pools)
- **DEX routers:** Uniswap UniversalRouter (ETH + Base), Uniswap V3 Router 1 & 2, SushiSwap, 1inch AggregationRouter, Paraswap
- **Bridges:** Across, Stargate, Hop, Multichain, Polygon bridge
- **MEV:** Flashbots relay addresses (top 3 builders)
- **Multisig:** Safe/Gnosis factory v1 + v2

To add a contract, add it to the appropriate `Set` in `utils.ts`.

---

## Rate limiting & API tiers

| Behavior | Detail |
|---|---|
| Min delay between API calls | 200 ms |
| Retry on HTTP 429 | 3 attempts, exponential backoff |
| Session cache | In-memory, per-address deduplication |
| Free tier support | Yes — Etherscan free tier (5 req/s) works |

No API key = requests go through Etherscan's public rate limit (1 req/5s). Results are identical; just slower.

---

## Configuration

| Variable | Required | Default | Notes |
|---|---|---|---|
| `ETHERSCAN_API_KEY` | Recommended | — | Free tier at etherscan.io/myapikey |
| `BASESCAN_API_KEY` | For Base analysis | — | Free tier at basescan.org/myapikey |
| `ETH_RPC_URL` | No | `https://eth.llamarpc.com` | Any JSON-RPC endpoint |
| `BASE_RPC_URL` | No | `https://mainnet.base.org` | Any Base JSON-RPC endpoint |

Set `DEBUG=1` for verbose error stack traces.

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The short version: open an issue before a large change, keep classifiers stateless, cite on-chain evidence for new signals.

## Security

See [SECURITY.md](SECURITY.md). This tool only reads public data. Never commit your `.env`.

---

## Disclaimer

This tool analyzes **publicly available** on-chain data. Classification results are probabilistic heuristics, not accusations. A high suspicion score does not prove wrongdoing. Use for research, OSINT, due diligence, or educational purposes only.

The authors are not responsible for decisions made based on this tool's output.
