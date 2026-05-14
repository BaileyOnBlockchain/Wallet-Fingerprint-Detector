import { ethers } from 'ethers';
import { WalletData } from '../fetcher.js';
import { MULTISIG_FACTORIES } from '../utils.js';
import { ClassifierResult, Signal } from '../analyzer.js';

const ETH_01 = ethers.parseEther('0.1');
const DAYS_7_SECS = 7 * 86400;

/**
 * Detects developer wallet patterns:
 * - Contract deployments
 * - Funded-then-deployed pattern
 * - Multisig factory interactions
 * - Team fund distribution pattern
 * - Early interactor with a token contract
 * - Large single-token concentration
 */
export function classifyDev(data: WalletData[]): ClassifierResult {
  const signals: Signal[] = [];
  let totalScore = 0;

  for (const walletData of data) {
    const { normalTxs, tokenTransfers, contractCreations, address } = walletData;
    const lowerAddress = address.toLowerCase();

    // Direct contract deployments
    if (contractCreations.length > 0) {
      const pts = Math.min(contractCreations.length * 8, 40);
      signals.push({
        category: 'DEV',
        label: `contract deployments: ${contractCreations.length}`,
        weight: 0.9,
        points: pts,
        chain: walletData.chain,
      });
      totalScore += pts;
    }

    // Funded-then-deployed pattern:
    // Wallet received ETH, then within 7 days deployed a contract
    if (contractCreations.length > 0) {
      const firstDeployTs = Math.min(
        ...contractCreations.map(tx => parseInt(tx.timeStamp)),
      );
      const earlyInboundEth = normalTxs.filter(tx => {
        const ts = parseInt(tx.timeStamp);
        const isInbound = tx.to.toLowerCase() === lowerAddress;
        const isEthTransfer = BigInt(tx.value) >= ETH_01;
        const isBeforeDeploy = ts < firstDeployTs;
        const isWithin7Days = firstDeployTs - ts < DAYS_7_SECS;
        return isInbound && isEthTransfer && isBeforeDeploy && isWithin7Days;
      });

      if (earlyInboundEth.length > 0) {
        signals.push({
          category: 'DEV',
          label: `funded-then-deployed pattern (${earlyInboundEth.length} funding txs before first deploy)`,
          weight: 0.85,
          points: 20,
          chain: walletData.chain,
        });
        totalScore += 20;
      }
    }

    // Multisig factory interactions
    const multisigInteractions = normalTxs.filter(tx =>
      MULTISIG_FACTORIES.has(tx.to?.toLowerCase() ?? ''),
    ).length;

    if (multisigInteractions > 0) {
      const pts = Math.min(multisigInteractions * 5, 15);
      signals.push({
        category: 'DEV',
        label: `multisig factory interactions: ${multisigInteractions}`,
        weight: 0.8,
        points: pts,
        chain: walletData.chain,
      });
      totalScore += pts;
    }

    // Team fund distribution:
    // Receives ETH from multiple senders, then redistributes to many addresses
    const inboundSenders = new Set(
      normalTxs
        .filter(tx => tx.to.toLowerCase() === lowerAddress && BigInt(tx.value) > 0n)
        .map(tx => tx.from.toLowerCase()),
    );
    const outboundRecipients = new Set(
      normalTxs
        .filter(tx => tx.from.toLowerCase() === lowerAddress && BigInt(tx.value) > 0n)
        .map(tx => tx.to?.toLowerCase() ?? ''),
    );

    if (inboundSenders.size >= 3 && outboundRecipients.size >= 3) {
      signals.push({
        category: 'DEV',
        label: `team fund distribution pattern (${inboundSenders.size} senders → ${outboundRecipients.size} recipients)`,
        weight: 0.7,
        points: 15,
        chain: walletData.chain,
      });
      totalScore += 15;
    }

    // Early interactor: interacted with a token contract in its first 10 txs
    // We detect this by checking if the wallet sent to a contract address that appears
    // rarely in the overall tx list and the wallet was among the first callers
    const contractsInteracted = new Map<string, number[]>();
    for (const tx of normalTxs) {
      if (tx.from.toLowerCase() === lowerAddress && tx.to) {
        const contract = tx.to.toLowerCase();
        const arr = contractsInteracted.get(contract) ?? [];
        arr.push(parseInt(tx.timeStamp));
        contractsInteracted.set(contract, arr);
      }
    }

    // Use token transfers to find early minting/receipt (wallet among first recipients)
    const tokenFirstSeen = new Map<string, number>();
    const tokenWalletFirstSeen = new Map<string, number>();

    for (const tx of tokenTransfers) {
      const token = tx.contractAddress.toLowerCase();
      const ts = parseInt(tx.timeStamp);

      if (!tokenFirstSeen.has(token) || ts < tokenFirstSeen.get(token)!) {
        tokenFirstSeen.set(token, ts);
      }
      if (tx.to.toLowerCase() === lowerAddress) {
        if (!tokenWalletFirstSeen.has(token) || ts < tokenWalletFirstSeen.get(token)!) {
          tokenWalletFirstSeen.set(token, ts);
        }
      }
    }

    let earlyTokenInteractions = 0;
    for (const [token, walletTs] of tokenWalletFirstSeen) {
      const tokenTs = tokenFirstSeen.get(token) ?? 0;
      // Wallet received token within 1 hour of the token's first recorded transfer
      if (walletTs - tokenTs < 3600) {
        earlyTokenInteractions++;
      }
    }

    if (earlyTokenInteractions > 0) {
      const pts = Math.min(earlyTokenInteractions * 3, 20);
      signals.push({
        category: 'DEV',
        label: `early token interactor: ${earlyTokenInteractions} tokens (within 1hr of first transfer)`,
        weight: 0.75,
        points: pts,
        chain: walletData.chain,
      });
      totalScore += pts;
    }

    // Large single-token concentration
    const tokenBalances = new Map<string, { received: bigint; sent: bigint; symbol: string }>();
    for (const tx of tokenTransfers) {
      const token = tx.contractAddress.toLowerCase();
      const entry = tokenBalances.get(token) ?? {
        received: 0n,
        sent: 0n,
        symbol: tx.tokenSymbol,
      };
      try {
        const val = BigInt(tx.value);
        if (tx.to.toLowerCase() === lowerAddress) {
          entry.received += val;
        } else if (tx.from.toLowerCase() === lowerAddress) {
          entry.sent += val;
        }
      } catch {
        // skip unparseable values
      }
      tokenBalances.set(token, entry);
    }

    for (const [, entry] of tokenBalances) {
      const netBalance = entry.received - entry.sent;
      if (netBalance <= 0n) continue;
      const totalReceived = entry.received;
      if (totalReceived === 0n) continue;

      // If net held is >50% of total received (potential large holder)
      const holdRatio = Number((netBalance * 100n) / totalReceived);
      if (holdRatio > 50 && entry.received > 1000n) {
        signals.push({
          category: 'DEV',
          label: `large ${entry.symbol} concentration (holding ${holdRatio}% of received tokens)`,
          weight: 0.65,
          points: 10,
          chain: walletData.chain,
        });
        totalScore += 10;
        break; // only flag once
      }
    }
  }

  const clamped = Math.min(totalScore, 100);
  const confidence: ClassifierResult['confidence'] =
    clamped >= 70 ? 'high' : clamped >= 40 ? 'medium' : 'low';

  return {
    category: 'DEV',
    score: clamped,
    confidence,
    signals,
  };
}
