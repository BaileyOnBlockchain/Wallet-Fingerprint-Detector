import { WalletData } from '../fetcher.js';
import { DEX_ROUTERS } from '../utils.js';
import { ClassifierResult, Signal } from '../analyzer.js';

const MINUTES_5_SECS = 5 * 60;

/**
 * Detects retail degen behavioral patterns:
 * - High frequency low-value token swaps
 * - DEX aggregator interactions
 * - Buying tokens within minutes of launch
 * - High failed tx rate (aping too fast)
 * - Wide token variety (>50 unique tokens)
 * - Multi-L2 activity
 */
export function classifyDegen(data: WalletData[]): ClassifierResult {
  const signals: Signal[] = [];
  let totalScore = 0;

  const allChains = new Set(data.map(d => d.chain));

  for (const walletData of data) {
    const { normalTxs, tokenTransfers, address, chain } = walletData;
    const lowerAddress = address.toLowerCase();

    // DEX aggregator interactions
    const dexInteractions = normalTxs.filter(tx =>
      DEX_ROUTERS.has(tx.to?.toLowerCase() ?? ''),
    ).length;

    if (dexInteractions > 0) {
      const pts = Math.min(dexInteractions * 0.3, 20);
      signals.push({
        category: 'DEGEN',
        label: `DEX aggregator interactions: ${dexInteractions}`,
        weight: 0.5,
        points: pts,
        chain,
      });
      totalScore += pts;
    }

    // Unique tokens touched
    const uniqueTokensReceived = new Set(
      tokenTransfers
        .filter(tx => tx.to.toLowerCase() === lowerAddress)
        .map(tx => tx.contractAddress.toLowerCase()),
    ).size;

    if (uniqueTokensReceived > 50) {
      const pts = Math.min((uniqueTokensReceived - 50) * 0.2 + 15, 30);
      signals.push({
        category: 'DEGEN',
        label: `unique tokens bought: ${uniqueTokensReceived}`,
        weight: 0.5,
        points: pts,
        chain,
      });
      totalScore += pts;
    } else if (uniqueTokensReceived > 20) {
      signals.push({
        category: 'DEGEN',
        label: `unique tokens bought: ${uniqueTokensReceived}`,
        weight: 0.4,
        points: 8,
        chain,
      });
      totalScore += 8;
    }

    // Failed transactions (aping into txs too fast)
    const outboundTxs = normalTxs.filter(
      tx => tx.from.toLowerCase() === lowerAddress,
    );
    const failedTxs = outboundTxs.filter(tx => tx.isError === '1').length;

    if (outboundTxs.length > 0) {
      const failRate = failedTxs / outboundTxs.length;
      if (failRate > 0.05 && failedTxs > 5) {
        const pts = Math.min(failRate * 100 * 0.3, 20);
        signals.push({
          category: 'DEGEN',
          label: `high failed tx rate: ${failedTxs}/${outboundTxs.length} (${(failRate * 100).toFixed(1)}%)`,
          weight: 0.6,
          points: pts,
          chain,
        });
        totalScore += pts;
      }
    }

    // Buying tokens within minutes of their first transfer (launch sniping)
    const tokenFirstGlobalSeen = new Map<string, number>();
    for (const tx of tokenTransfers) {
      const token = tx.contractAddress.toLowerCase();
      const ts = parseInt(tx.timeStamp);
      if (!tokenFirstGlobalSeen.has(token) || ts < tokenFirstGlobalSeen.get(token)!) {
        tokenFirstGlobalSeen.set(token, ts);
      }
    }

    let earlyBuys = 0;
    for (const tx of tokenTransfers) {
      if (tx.to.toLowerCase() !== lowerAddress) continue;
      const token = tx.contractAddress.toLowerCase();
      const ts = parseInt(tx.timeStamp);
      const firstSeen = tokenFirstGlobalSeen.get(token) ?? ts;
      if (ts - firstSeen < MINUTES_5_SECS && ts !== firstSeen) {
        earlyBuys++;
      }
    }

    if (earlyBuys > 0) {
      const pts = Math.min(earlyBuys * 0.5, 20);
      signals.push({
        category: 'DEGEN',
        label: `token launches bought within 5 min: ${earlyBuys}`,
        weight: 0.55,
        points: pts,
        chain,
      });
      totalScore += pts;
    }

    // High swap frequency pattern: many small-value txs
    const smallTxs = outboundTxs.filter(tx => {
      try {
        const val = BigInt(tx.value);
        return val < BigInt('100000000000000000'); // < 0.1 ETH
      } catch {
        return false;
      }
    }).length;

    if (outboundTxs.length > 50 && smallTxs / outboundTxs.length > 0.7) {
      const pts = Math.min(smallTxs * 0.05, 15);
      signals.push({
        category: 'DEGEN',
        label: `high-frequency low-value swaps: ${smallTxs} txs <0.1 ETH`,
        weight: 0.45,
        points: pts,
        chain,
      });
      totalScore += pts;
    }
  }

  // Multi-chain activity bonus
  if (allChains.size > 1) {
    const activeChains = data.filter(d => d.normalTxs.length > 0).map(d => d.chain);
    if (activeChains.length > 1) {
      signals.push({
        category: 'DEGEN',
        label: `active on multiple chains: ${activeChains.join(', ')}`,
        weight: 0.4,
        points: 10,
        chain: 'ethereum',
      });
      totalScore += 10;
    }
  }

  const clamped = Math.min(totalScore, 100);
  const confidence: ClassifierResult['confidence'] =
    clamped >= 60 ? 'high' : clamped >= 30 ? 'medium' : 'low';

  return {
    category: 'DEGEN',
    score: clamped,
    confidence,
    signals,
  };
}
