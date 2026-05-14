import { ethers } from 'ethers';

/** Known contract addresses for pattern matching */
export const KNOWN_CONTRACTS = {
  TORNADO_CASH: '0x722122dF12D4e14e13Ac3b6895a86e84145b6967',
  TORNADO_CASH_PROXY: '0xd90e2f925DA726b50C4Ed8D0Fb90Ad053324F31b',
  UNISWAP_UNIVERSAL_ROUTER_ETH: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
  UNISWAP_UNIVERSAL_ROUTER_BASE: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
  ONEINCH_AGGREGATION_ROUTER: '0x1111111254EEB25477B68fb85Ed929f73A960582',
  SAFE_MULTISIG_FACTORY: '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2',
  SAFE_MULTISIG_FACTORY_V2: '0xC22834581EbC8527d974F8a1c97E1bEA4EF910BC',
  ACROSS_SPOKE_POOL: '0x5c7BCd6E7De5423a257D81B442095A1a6ced35C5',
  STARGATE_ROUTER: '0x8731d54E9D02c286767d56ac03e8037C07e01e98',
  HOP_BRIDGE: '0xb8901acB165ed027E32754E0FFe830802919727f',
  PARASWAP_ROUTER: '0xDEF171Fe48CF0115B1d80b88dc8eAB59176FEe57',
  FLASHBOTS_RELAY_1: '0xDAFEA492D9c6733ae3d56b7Ed1ADB60692c98Bc5',
  FLASHBOTS_RELAY_2: '0x1f9090aaE28b8a3dCeaDf281B0F12828e676c326',
  FLASHBOTS_RELAY_3: '0x388C818CA8B9251b393131C08a736A67ccB19297',
} as const;

/** All tornado cash and mixer-related addresses */
export const MIXER_ADDRESSES = new Set([
  KNOWN_CONTRACTS.TORNADO_CASH.toLowerCase(),
  KNOWN_CONTRACTS.TORNADO_CASH_PROXY.toLowerCase(),
  '0x910Cbd523D972eb0a6f4cAe4618aD62622b39DbF'.toLowerCase(), // TC 10 ETH
  '0xA160cdAB225685dA1d56aa342Ad8841c3b53f291'.toLowerCase(), // TC 100 ETH
  '0xD4B88Df4D29F5CedD6857912842cff3b20C8Cfa3'.toLowerCase(), // TC 0.1 ETH
  '0xFD8610d20aA15b7B2E3Be39B396a1bC3516c7144'.toLowerCase(), // TC 1 ETH
]);

/** DEX aggregator and swap router addresses */
export const DEX_ROUTERS = new Set([
  KNOWN_CONTRACTS.UNISWAP_UNIVERSAL_ROUTER_ETH.toLowerCase(),
  KNOWN_CONTRACTS.ONEINCH_AGGREGATION_ROUTER.toLowerCase(),
  KNOWN_CONTRACTS.PARASWAP_ROUTER.toLowerCase(),
  '0xE592427A0AEce92De3Edee1F18E0157C05861564'.toLowerCase(), // Uniswap V3 Router
  '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45'.toLowerCase(), // Uniswap V3 Router 2
  '0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F'.toLowerCase(), // SushiSwap Router
]);

/** Institutional bridge addresses */
export const BRIDGE_ADDRESSES = new Set([
  KNOWN_CONTRACTS.ACROSS_SPOKE_POOL.toLowerCase(),
  KNOWN_CONTRACTS.STARGATE_ROUTER.toLowerCase(),
  KNOWN_CONTRACTS.HOP_BRIDGE.toLowerCase(),
  '0x3666f603Cc164936C1b87e207F36BEBa4AC5f18d'.toLowerCase(), // Multichain
  '0x40EC5B33f54e0E8A33A975908C5BA1c14e5BbbDf'.toLowerCase(), // Polygon Bridge
]);

/** Flashbots and private relay addresses */
export const FLASHBOTS_ADDRESSES = new Set([
  KNOWN_CONTRACTS.FLASHBOTS_RELAY_1.toLowerCase(),
  KNOWN_CONTRACTS.FLASHBOTS_RELAY_2.toLowerCase(),
  KNOWN_CONTRACTS.FLASHBOTS_RELAY_3.toLowerCase(),
]);

/** Multisig factory addresses */
export const MULTISIG_FACTORIES = new Set([
  KNOWN_CONTRACTS.SAFE_MULTISIG_FACTORY.toLowerCase(),
  KNOWN_CONTRACTS.SAFE_MULTISIG_FACTORY_V2.toLowerCase(),
  '0x76E2cFc1F5Fa8F6a5b3fC4c8F4788F0116861F9B'.toLowerCase(), // Gnosis Safe 1.1.1
]);

/**
 * Validates and checksums an Ethereum address.
 * Throws if the address is invalid.
 */
export function normalizeAddress(address: string): string {
  if (!ethers.isAddress(address)) {
    throw new Error(`Invalid Ethereum address: ${address}`);
  }
  return ethers.getAddress(address);
}

/** Truncates an address for display: 0x1234...abcd */
export function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

/** Formats a number with thousands separators */
export function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

/** Formats ETH value from wei (bigint) to human-readable string */
export function formatEth(wei: bigint, decimals = 4): string {
  return parseFloat(ethers.formatEther(wei)).toFixed(decimals);
}

/** Converts seconds to a human-readable duration string */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`;
}

/** Renders a text progress bar for score display */
export function renderBar(score: number, width = 10): string {
  const filled = Math.round((score / 100) * width);
  const empty = width - filled;
  return '█'.repeat(filled) + '░'.repeat(empty);
}

/** Calculates the Unix timestamp for N days ago */
export function daysAgo(days: number): number {
  return Math.floor(Date.now() / 1000) - days * 86400;
}

/**
 * Sleeps for the given number of milliseconds.
 * Used for API rate limiting.
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** Groups an array into chunks of the given size */
export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

/** Computes median of a number array */
export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Returns the minimum of two numbers */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
