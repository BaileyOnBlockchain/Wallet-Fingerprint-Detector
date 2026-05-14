import { WalletData, EtherscanTx } from '../fetcher.js';
import { FLASHBOTS_ADDRESSES, MIXER_ADDRESSES } from '../utils.js';
import { ClassifierResult, Signal } from '../analyzer.js';

/**
 * Detects bot/sniper behavioral patterns:
 * - Sub-second burst transactions
 * - Multiple txs in same block
 * - Algorithmic gas pricing
 * - MEV / flashbots interactions
 * - Zero failed transactions across large samples
 */
export function classifyBot(data: WalletData[]): ClassifierResult {
  const signals: Signal[] = [];
  let totalScore = 0;

  for (const walletData of data) {
    const { normalTxs, address } = walletData;
    const lowerAddress = address.toLowerCase();

    if (normalTxs.length === 0) continue;

    // Group txs by block to find same-block batches
    const byBlock = new Map<string, EtherscanTx[]>();
    for (const tx of normalTxs) {
      if (tx.from.toLowerCase() !== lowerAddress) continue;
      const existing = byBlock.get(tx.blockNumber) ?? [];
      existing.push(tx);
      byBlock.set(tx.blockNumber, existing);
    }

    let sameBlockInstances = 0;
    for (const [, txsInBlock] of byBlock) {
      if (txsInBlock.length > 1) sameBlockInstances += txsInBlock.length - 1;
    }

    if (sameBlockInstances > 0) {
      const pts = Math.min(sameBlockInstances * 0.9, 40);
      signals.push({
        category: 'BOT',
        label: `same-block txs: ${sameBlockInstances}`,
        weight: 0.9,
        points: pts,
        chain: walletData.chain,
      });
      totalScore += pts;
    }

    // Detect burst speed: find average gap in bursts of 5+ txs within 30s windows
    const outboundTxs = normalTxs
      .filter(tx => tx.from.toLowerCase() === lowerAddress)
      .sort((a, b) => parseInt(a.timeStamp) - parseInt(b.timeStamp));

    const burstSpeeds: number[] = [];
    for (let i = 0; i < outboundTxs.length - 4; i++) {
      const window = outboundTxs.slice(i, i + 5);
      const span =
        parseInt(window[4].timeStamp) - parseInt(window[0].timeStamp);
      if (span > 0 && span <= 30) {
        burstSpeeds.push(span / 4);
      }
    }

    if (burstSpeeds.length > 0) {
      const avgBurstSpeed =
        burstSpeeds.reduce((a, b) => a + b, 0) / burstSpeeds.length;
      if (avgBurstSpeed < 3) {
        const pts = Math.min((3 - avgBurstSpeed) * 10 + 15, 35);
        signals.push({
          category: 'BOT',
          label: `avg burst speed: ${avgBurstSpeed.toFixed(1)}s`,
          weight: 0.8,
          points: pts,
          chain: walletData.chain,
        });
        totalScore += pts;
      }
    }

    // Zero failed txs across a large sample is inhuman
    const outboundCount = outboundTxs.length;
    const failedTxs = outboundTxs.filter(tx => tx.isError === '1').length;
    if (outboundCount > 50 && failedTxs === 0) {
      const pts = Math.min(outboundCount * 0.02, 20);
      signals.push({
        category: 'BOT',
        label: `0 failed txs across ${outboundCount} attempts (inhuman)`,
        weight: 0.7,
        points: pts,
        chain: walletData.chain,
      });
      totalScore += pts;
    }

    // Algorithmic gas pricing: check if gasPrice is always at or just above base fee
    // Heuristic: low standard deviation in gasPrice relative to mean
    const gasPrices = outboundTxs
      .filter(tx => tx.gasPrice !== '0')
      .map(tx => BigInt(tx.gasPrice));

    if (gasPrices.length > 20) {
      const gpNums = gasPrices.map(g => Number(g));
      const mean = gpNums.reduce((a, b) => a + b, 0) / gpNums.length;
      const variance =
        gpNums.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / gpNums.length;
      const stdDev = Math.sqrt(variance);
      const cv = stdDev / mean; // coefficient of variation

      if (cv < 0.05) {
        // extremely uniform gas pricing
        signals.push({
          category: 'BOT',
          label: `gas pricing pattern consistent with algorithmic trading (CV=${cv.toFixed(3)})`,
          weight: 0.75,
          points: 18,
          chain: walletData.chain,
        });
        totalScore += 18;
      }
    }

    // Flashbots / private relay interactions
    const flashbotsInteractions = normalTxs.filter(
      tx =>
        FLASHBOTS_ADDRESSES.has(tx.to?.toLowerCase() ?? '') ||
        FLASHBOTS_ADDRESSES.has(tx.from.toLowerCase()),
    ).length;

    if (flashbotsInteractions > 0) {
      const pts = Math.min(flashbotsInteractions * 3, 15);
      signals.push({
        category: 'BOT',
        label: `flashbots/private relay interactions: ${flashbotsInteractions}`,
        weight: 0.85,
        points: pts,
        chain: walletData.chain,
      });
      totalScore += pts;
    }

    // High volume of unique token buys (sniper pattern)
    const outboundTokenBuys = walletData.tokenTransfers.filter(
      tx => tx.to.toLowerCase() === lowerAddress,
    );
    const uniqueTokensBought = new Set(
      outboundTokenBuys.map(tx => tx.contractAddress.toLowerCase()),
    ).size;

    if (uniqueTokensBought > 30) {
      const pts = Math.min(uniqueTokensBought * 0.3, 20);
      signals.push({
        category: 'BOT',
        label: `high-volume token sniping: ${uniqueTokensBought} unique tokens bought`,
        weight: 0.6,
        points: pts,
        chain: walletData.chain,
      });
      totalScore += pts;
    }
  }

  const clamped = Math.min(totalScore, 100);
  const confidence: ClassifierResult['confidence'] =
    clamped >= 70 ? 'high' : clamped >= 40 ? 'medium' : 'low';

  return {
    category: 'BOT',
    score: clamped,
    confidence,
    signals,
  };
}
