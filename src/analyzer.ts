import { WalletData, Chain } from './fetcher.js';
import { classifyBot } from './classifiers/bot.js';
import { classifyWhale } from './classifiers/whale.js';
import { classifyDev } from './classifiers/dev.js';
import { classifyRugger } from './classifiers/rugger.js';
import { classifyDegen } from './classifiers/degen.js';
import { ethers } from 'ethers';

/** Category types for wallet classification */
export type Category = 'BOT' | 'WHALE' | 'DEV' | 'RUGGER' | 'DEGEN';

/** Confidence level for a classification */
export type ConfidenceLevel = 'low' | 'medium' | 'high';

/** A single weighted signal contributing to a classifier's score */
export interface Signal {
  category: Category;
  label: string;
  weight: number;
  points: number;
  chain: Chain;
}

/** Result from a single classifier */
export interface ClassifierResult {
  category: Category;
  score: number;
  confidence: ConfidenceLevel;
  signals: Signal[];
}

/** Aggregated chain statistics for display */
export interface ChainStats {
  chain: Chain;
  txCount: number;
  tokenCount: number;
  ethBalance: string;
  contractsDeployed: number;
  uniqueTokens: number;
  failedTxs: number;
  walletAgeSeconds: number;
  avgTxValueEth: string;
}

/** Complete fingerprint analysis result */
export interface FingerprintResult {
  address: string;
  chains: Chain[];
  primaryType: Category;
  primaryScore: number;
  primaryConfidence: ConfidenceLevel;
  secondaryType: Category | null;
  secondaryScore: number;
  secondaryConfidence: ConfidenceLevel;
  suspicionIndex: number;
  sophisticationIndex: number;
  allScores: Record<Category, ClassifierResult>;
  chainStats: ChainStats[];
  riskFlags: string[];
  clearFlags: string[];
  timestamp: number;
}

/**
 * Runs all classifiers against the provided wallet data (one or two chains)
 * and assembles the complete fingerprint result.
 */
export function analyzeWallet(dataList: WalletData[]): FingerprintResult {
  const address = dataList[0].address;
  const chains = dataList.map(d => d.chain);

  const botResult = classifyBot(dataList);
  const whaleResult = classifyWhale(dataList);
  const devResult = classifyDev(dataList);
  const ruggerResult = classifyRugger(dataList);
  const degenResult = classifyDegen(dataList);

  const allScores: Record<Category, ClassifierResult> = {
    BOT: botResult,
    WHALE: whaleResult,
    DEV: devResult,
    RUGGER: ruggerResult,
    DEGEN: degenResult,
  };

  // Sort categories by score descending
  const sorted = (Object.entries(allScores) as [Category, ClassifierResult][]).sort(
    (a, b) => b[1].score - a[1].score,
  );

  const [primaryCat, primaryResult] = sorted[0];
  const [secondaryCat, secondaryResult] = sorted[1];

  // Suspicion index: weighted combo of rugger and bot scores
  const suspicionIndex = Math.min(
    Math.round(ruggerResult.score * 0.6 + botResult.score * 0.4),
    100,
  );

  // Sophistication index: weighted combo of whale and dev scores
  const sophisticationIndex = Math.min(
    Math.round(whaleResult.score * 0.5 + devResult.score * 0.5),
    100,
  );

  const chainStats = dataList.map(d => buildChainStats(d));
  const { riskFlags, clearFlags } = buildFlags(dataList, allScores);

  return {
    address,
    chains,
    primaryType: primaryCat,
    primaryScore: primaryResult.score,
    primaryConfidence: primaryResult.confidence,
    secondaryType: secondaryResult.score > 0 ? secondaryCat : null,
    secondaryScore: secondaryResult.score,
    secondaryConfidence: secondaryResult.confidence,
    suspicionIndex,
    sophisticationIndex,
    allScores,
    chainStats,
    riskFlags,
    clearFlags,
    timestamp: Date.now(),
  };
}

/** Builds chain-level stats summary */
function buildChainStats(data: WalletData): ChainStats {
  const lowerAddress = data.address.toLowerCase();
  const outboundTxs = data.normalTxs.filter(
    tx => tx.from.toLowerCase() === lowerAddress,
  );

  const totalValue = outboundTxs.reduce((acc, tx) => {
    try {
      return acc + BigInt(tx.value);
    } catch {
      return acc;
    }
  }, 0n);

  const avgTxValueWei =
    outboundTxs.length > 0 ? totalValue / BigInt(outboundTxs.length) : 0n;

  const timestamps = data.normalTxs.map(tx => parseInt(tx.timeStamp)).filter(Boolean);
  const walletAgeSeconds =
    timestamps.length >= 2
      ? Math.max(...timestamps) - Math.min(...timestamps)
      : 0;

  const uniqueTokens = new Set(
    data.tokenTransfers.map(tx => tx.contractAddress.toLowerCase()),
  ).size;

  const failedTxs = outboundTxs.filter(tx => tx.isError === '1').length;

  return {
    chain: data.chain,
    txCount: data.normalTxs.length,
    tokenCount: data.tokenTransfers.length,
    ethBalance: parseFloat(ethers.formatEther(data.ethBalance)).toFixed(4),
    contractsDeployed: data.contractCreations.length,
    uniqueTokens,
    failedTxs,
    walletAgeSeconds,
    avgTxValueEth: parseFloat(ethers.formatEther(avgTxValueWei)).toFixed(4),
  };
}

/** Assembles human-readable risk and clear flags for the report */
function buildFlags(
  dataList: WalletData[],
  scores: Record<Category, ClassifierResult>,
): { riskFlags: string[]; clearFlags: string[] } {
  const riskFlags: string[] = [];
  const clearFlags: string[] = [];

  // Aggregate all signals
  const allSignals = Object.values(scores).flatMap(r => r.signals);

  // Promote high-weight signals to flags
  for (const signal of allSignals) {
    if (signal.weight >= 0.85 && signal.points >= 15) {
      riskFlags.push(signal.label);
    }
  }

  // Check for mixer interactions (always a risk flag)
  const hasMixerSignal = allSignals.some(
    s => s.category === 'RUGGER' && s.label.includes('mixer'),
  );
  if (hasMixerSignal && !riskFlags.some(f => f.includes('mixer'))) {
    riskFlags.push('Tornado Cash / mixer interactions detected');
  }

  // Generate clear flags
  let hasContracts = false;
  let hasMixerInteraction = false;
  let hasFailedTxs = false;

  for (const data of dataList) {
    if (data.contractCreations.length > 0) hasContracts = true;
    if (
      data.normalTxs.some(tx => tx.isError === '1') &&
      data.normalTxs.filter(tx => tx.isError === '1').length > 0
    ) {
      hasFailedTxs = true;
    }
  }

  hasMixerInteraction = riskFlags.some(f => f.includes('mixer') || f.includes('Tornado'));

  if (!hasContracts) clearFlags.push('No contract deployments');
  if (!hasMixerInteraction) clearFlags.push('No mixer interactions detected');
  if (!hasFailedTxs) {
    // Paradoxically, truly zero failures on large sample is a bot signal, flagged elsewhere
  }
  if (scores.RUGGER.score < 15) clearFlags.push('No rug puller patterns detected');

  return { riskFlags, clearFlags };
}
