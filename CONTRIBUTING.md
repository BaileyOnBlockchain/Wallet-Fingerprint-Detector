# Contributing

Contributions are welcome — bug fixes, new classifiers, improved signal weights, and better heuristics all help.

## Before you start

Open an issue describing what you want to add or fix. For significant classifier changes, describe the on-chain evidence / data you're basing the signal on.

## Setup

```bash
git clone https://github.com/BaileyOnBlockchain/Wallet-Fingerprint-Detector
cd wallet-fingerprint-detector
npm install
cp .env.example .env
# Add your API keys
```

## Development workflow

```bash
npm run dev -- analyze <address>   # ts-node, no build step
npm run build                      # compile TypeScript
npm start -- analyze <address>     # run compiled output
```

## Adding a classifier signal

Signals live in `src/classifiers/<category>.ts`. Each signal follows this shape:

```typescript
signals.push({
  category: 'BOT',           // matches the classifier file
  label: 'human-readable description of what was detected',
  weight: 0.8,               // 0.0–1.0, how reliable is this signal
  points: 24,                // contribution to the category score (capped at 100 total)
  chain: walletData.chain,
});
```

**Weight guidance:**
| Weight | Meaning |
|--------|---------|
| 0.9–1.0 | Near-definitive signal (e.g. mixer interaction) |
| 0.7–0.89 | Strong behavioral indicator |
| 0.5–0.69 | Supporting signal, easily combined |
| 0.3–0.49 | Weak / easily explained by non-target behavior |

Scores are clamped to 100 per classifier. Don't inflate points — a single overwhelmingly strong signal should cap at ~50 pts; combinations get you to 100.

## Code style

- TypeScript strict mode — no `any`
- JSDoc on every exported function (one line is fine; describe the *why* not the *what*)
- No inline comments unless the logic is genuinely non-obvious
- Keep classifiers stateless — they receive `WalletData[]` and return `ClassifierResult`

## Pull request checklist

- [ ] `npm run build` passes with zero errors
- [ ] New signals are documented in the classifier's JSDoc
- [ ] Known contract addresses go in `src/utils.ts` `KNOWN_CONTRACTS`
- [ ] Update `README.md` if you've changed classifier behavior or added a new signal

## Reporting false positives / negatives

If a wallet is misclassified, open an issue with:
1. The address (or a sanitized example reproducing the pattern)
2. What the tool reported vs what you believe it should report
3. The specific signals that fired incorrectly

Classifier tuning is empirical — concrete on-chain examples always beat intuition.
