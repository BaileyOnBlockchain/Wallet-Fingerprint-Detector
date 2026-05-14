import { ethers } from 'ethers';
import { WalletData } from '../fetcher.js';
import { MIXER_ADDRESSES } from '../utils.js';
import { ClassifierResult, Signal } from '../analyzer.js';

const ETH_5 = ethers.parseEther('5');
const DAYS_60_SECS = 60 * 86400;
const DAYS_3_SECS = 3 * 86400;

/**
 * Detects rug puller patterns — always surfaced prominently in reports.
 * Signals:
 * - Deploy → receive ETH from many → large outbound → silence
 * - LP removal after price pump
 * - Mixer / Tornado Cash interactions
 * - Young wallet age with above patterns
 * - Multiple contract deployments with same lifecycle
 */
export function classifyRugger(data: WalletData[]): ClassifierResult {
  const signals: Signal[] = [];
  let totalScore = 0;

  for (const walletData of data) {
    const {
      normalTxs,
      contractCreations,
      tokenTransfers,
      address,
      chain,
    } = walletData;
    const lowerAddress = address.toLowerCase();

    // Mixer / Tornado Cash interactions — hard indicator
    const mixerInteractions = normalTxs.filter(
      tx =>
        MIXER_ADDRESSES.has(tx.to?.toLowerCase() ?? '') ||
        MIXER_ADDRESSES.has(tx.from.toLowerCase()),
    ).length;

    if (mixerInteractions > 0) {
      const pts = Math.min(mixerInteractions * 15, 45);
      signals.push({
        category: 'RUGGER',
        label: `mixer/Tornado Cash interactions: ${mixerInteractions}`,
        weight: 1.0,
        points: pts,
        chain,
      });
      totalScore += pts;
    }

    // Deploy → collect → dump → silence pattern per deployed contract
    for (const deployTx of contractCreations) {
      const deployTs = parseInt(deployTx.timeStamp);
      const deployedContract = deployTx.contractAddress.toLowerCase();

      // ETH inflows after deploy (from many senders)
      const inboundAfterDeploy = normalTxs.filter(tx => {
        const ts = parseInt(tx.timeStamp);
        return (
          tx.to.toLowerCase() === lowerAddress &&
          BigInt(tx.value) > 0n &&
          ts > deployTs
        );
      });

      const uniqueSenders = new Set(
        inboundAfterDeploy.map(tx => tx.from.toLowerCase()),
      ).size;

      if (uniqueSenders < 5) continue;

      // Large outbound ETH tx after collecting
      const largeOutboundAfterDeploy = normalTxs.filter(tx => {
        const ts = parseInt(tx.timeStamp);
        return (
          tx.from.toLowerCase() === lowerAddress &&
          BigInt(tx.value) >= ETH_5 &&
          ts > deployTs
        );
      });

      if (largeOutboundAfterDeploy.length === 0) continue;

      // Check for silence after the large outbound (no txs in 3+ days)
      const lastLargeOutTs = Math.max(
        ...largeOutboundAfterDeploy.map(tx => parseInt(tx.timeStamp)),
      );

      const txsAfterDump = normalTxs.filter(tx => {
        const ts = parseInt(tx.timeStamp);
        return ts > lastLargeOutTs + DAYS_3_SECS;
      }).length;

      const totalEthCollected = inboundAfterDeploy
        .reduce((acc, tx) => {
          try {
            return acc + BigInt(tx.value);
          } catch {
            return acc;
          }
        }, 0n);

      if (txsAfterDump === 0) {
        // Classic rug: deploy → collect → dump → gone
        const ethAmt = parseFloat(ethers.formatEther(totalEthCollected));
        signals.push({
          category: 'RUGGER',
          label: `rug pattern detected: deploy → ${uniqueSenders} contributors (${ethAmt.toFixed(2)} ETH) → dump → silence`,
          weight: 1.0,
          points: 50,
          chain,
        });
        totalScore += 50;
      } else if (txsAfterDump < 10) {
        // Partial rug or suspicious pattern
        const ethAmt = parseFloat(ethers.formatEther(totalEthCollected));
        signals.push({
          category: 'RUGGER',
          label: `suspicious pattern: deploy → ${uniqueSenders} contributors (${ethAmt.toFixed(2)} ETH) → large outbound (minimal activity after)`,
          weight: 0.85,
          points: 30,
          chain,
        });
        totalScore += 30;
      }
    }

    // LP removal pattern: wallet provided liquidity then removed 100%
    // Detect via token transfers involving LP tokens (common symbols: UNI-V2, CAKE-LP, etc.)
    const lpTokenTransfers = tokenTransfers.filter(tx => {
      const symbol = tx.tokenSymbol.toUpperCase();
      return (
        symbol.includes('UNI-V') ||
        symbol.includes('CAKE-LP') ||
        symbol.includes('-LP') ||
        symbol.includes('SLP') ||
        symbol === 'UNI'
      );
    });

    if (lpTokenTransfers.length > 0) {
      const lpInbound = lpTokenTransfers.filter(
        tx => tx.to.toLowerCase() === lowerAddress,
      );
      const lpOutbound = lpTokenTransfers.filter(
        tx => tx.from.toLowerCase() === lowerAddress,
      );

      if (lpInbound.length > 0 && lpOutbound.length > 0) {
        const totalIn = lpInbound.reduce((acc, tx) => {
          try {
            return acc + BigInt(tx.value);
          } catch {
            return acc;
          }
        }, 0n);
        const totalOut = lpOutbound.reduce((acc, tx) => {
          try {
            return acc + BigInt(tx.value);
          } catch {
            return acc;
          }
        }, 0n);

        // Removed ≥ 90% of LP tokens
        if (totalIn > 0n && (totalOut * 100n) / totalIn >= 90n) {
          signals.push({
            category: 'RUGGER',
            label: `LP removal detected: removed ≥90% of liquidity position`,
            weight: 0.9,
            points: 25,
            chain,
          });
          totalScore += 25;
        }
      }
    }

    // Wallet age < 60 days with contract deployments is a risk multiplier
    if (contractCreations.length > 0 && normalTxs.length > 0) {
      const firstTxTs = Math.min(...normalTxs.map(tx => parseInt(tx.timeStamp)));
      const lastTxTs = Math.max(...normalTxs.map(tx => parseInt(tx.timeStamp)));
      const walletAgeSeconds = lastTxTs - firstTxTs;

      if (walletAgeSeconds < DAYS_60_SECS && contractCreations.length >= 2) {
        signals.push({
          category: 'RUGGER',
          label: `young wallet (${Math.round(walletAgeSeconds / 86400)} days) with ${contractCreations.length} contract deployments`,
          weight: 0.8,
          points: 20,
          chain,
        });
        totalScore += 20;
      }
    }

    // Multiple serial contract deployments (spray-and-rug pattern)
    if (contractCreations.length >= 3) {
      signals.push({
        category: 'RUGGER',
        label: `serial deployer: ${contractCreations.length} contracts deployed`,
        weight: 0.7,
        points: Math.min(contractCreations.length * 3, 15),
        chain,
      });
      totalScore += Math.min(contractCreations.length * 3, 15);
    }
  }

  const clamped = Math.min(totalScore, 100);
  const confidence: ClassifierResult['confidence'] =
    clamped >= 60 ? 'high' : clamped >= 30 ? 'medium' : 'low';

  return {
    category: 'RUGGER',
    score: clamped,
    confidence,
    signals,
  };
}
