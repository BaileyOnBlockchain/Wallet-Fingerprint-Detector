import { ethers } from 'ethers';
import { WalletData } from '../fetcher.js';
import { BRIDGE_ADDRESSES } from '../utils.js';
import { ClassifierResult, Signal } from '../analyzer.js';

const ETH_100 = ethers.parseEther('100');
const ETH_10 = ethers.parseEther('10');
const ETH_1 = ethers.parseEther('1');
const DAYS_30_SECS = 30 * 86400;

/**
 * Detects whale behavioral patterns:
 * - Balance > 100 ETH
 * - Regular large-value transactions (>10 ETH)
 * - Institutional bridge usage
 * - Low frequency / high value ratio
 * - Long-term token holding (avg >30 days before sell)
 */
export function classifyWhale(data: WalletData[]): ClassifierResult {
  const signals: Signal[] = [];
  let totalScore = 0;

  for (const walletData of data) {
    const { normalTxs, tokenTransfers, ethBalance, address } = walletData;
    const lowerAddress = address.toLowerCase();

    // Large balance signal
    if (ethBalance >= ETH_100) {
      const ethAmt = parseFloat(ethers.formatEther(ethBalance));
      const pts = Math.min(30 + Math.log10(ethAmt / 100) * 10, 45);
      signals.push({
        category: 'WHALE',
        label: `balance > 100 ETH (${ethAmt.toFixed(2)} ETH)`,
        weight: 0.95,
        points: pts,
        chain: walletData.chain,
      });
      totalScore += pts;
    } else if (ethBalance >= ETH_10) {
      signals.push({
        category: 'WHALE',
        label: `balance > 10 ETH (${parseFloat(ethers.formatEther(ethBalance)).toFixed(2)} ETH)`,
        weight: 0.6,
        points: 12,
        chain: walletData.chain,
      });
      totalScore += 12;
    }

    // Large single transactions
    const largeTxs = normalTxs.filter(tx => {
      try {
        return BigInt(tx.value) >= ETH_10;
      } catch {
        return false;
      }
    });

    if (largeTxs.length > 0) {
      const pts = Math.min(largeTxs.length * 4, 25);
      signals.push({
        category: 'WHALE',
        label: `large txs (>10 ETH): ${largeTxs.length}`,
        weight: 0.8,
        points: pts,
        chain: walletData.chain,
      });
      totalScore += pts;
    }

    // Institutional bridge usage
    const bridgeInteractions = normalTxs.filter(
      tx => BRIDGE_ADDRESSES.has(tx.to?.toLowerCase() ?? ''),
    ).length;

    if (bridgeInteractions > 0) {
      const pts = Math.min(bridgeInteractions * 3, 15);
      signals.push({
        category: 'WHALE',
        label: `institutional bridge usage: ${bridgeInteractions} interactions`,
        weight: 0.7,
        points: pts,
        chain: walletData.chain,
      });
      totalScore += pts;
    }

    // Low frequency / high value ratio
    const outboundTxs = normalTxs.filter(
      tx => tx.from.toLowerCase() === lowerAddress,
    );
    if (outboundTxs.length > 0) {
      const totalValue = outboundTxs.reduce((acc, tx) => {
        try {
          return acc + BigInt(tx.value);
        } catch {
          return acc;
        }
      }, 0n);
      const avgValue = totalValue / BigInt(outboundTxs.length);

      if (avgValue >= ETH_1 && outboundTxs.length < 200) {
        signals.push({
          category: 'WHALE',
          label: `low tx frequency with high avg value (${parseFloat(ethers.formatEther(avgValue)).toFixed(2)} ETH/tx)`,
          weight: 0.75,
          points: 15,
          chain: walletData.chain,
        });
        totalScore += 15;
      }
    }

    // Token holding duration analysis
    // Build per-token in/out timestamp pairs to estimate hold time
    const tokenInTimestamps = new Map<string, number[]>();
    const tokenOutTimestamps = new Map<string, number[]>();

    for (const tx of tokenTransfers) {
      const token = tx.contractAddress.toLowerCase();
      const ts = parseInt(tx.timeStamp);

      if (tx.to.toLowerCase() === lowerAddress) {
        const arr = tokenInTimestamps.get(token) ?? [];
        arr.push(ts);
        tokenInTimestamps.set(token, arr);
      }
      if (tx.from.toLowerCase() === lowerAddress) {
        const arr = tokenOutTimestamps.get(token) ?? [];
        arr.push(ts);
        tokenOutTimestamps.set(token, arr);
      }
    }

    const holdDurations: number[] = [];
    for (const [token, inTimes] of tokenInTimestamps) {
      const outTimes = tokenOutTimestamps.get(token);
      if (!outTimes || outTimes.length === 0) continue;
      const firstIn = Math.min(...inTimes);
      const firstOut = Math.min(...outTimes);
      if (firstOut > firstIn) {
        holdDurations.push(firstOut - firstIn);
      }
    }

    if (holdDurations.length >= 5) {
      const avgHold =
        holdDurations.reduce((a, b) => a + b, 0) / holdDurations.length;
      if (avgHold > DAYS_30_SECS) {
        const days = Math.round(avgHold / 86400);
        signals.push({
          category: 'WHALE',
          label: `avg token hold time: ${days} days (long-term holder)`,
          weight: 0.65,
          points: 12,
          chain: walletData.chain,
        });
        totalScore += 12;
      }
    }
  }

  const clamped = Math.min(totalScore, 100);
  const confidence: ClassifierResult['confidence'] =
    clamped >= 70 ? 'high' : clamped >= 40 ? 'medium' : 'low';

  return {
    category: 'WHALE',
    score: clamped,
    confidence,
    signals,
  };
}
