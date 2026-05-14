import axios, { AxiosError } from 'axios';
import { ethers } from 'ethers';
import { sleep } from './utils.js';

/** Supported chains */
export type Chain = 'ethereum' | 'base';

/** Raw transaction from Etherscan API */
export interface EtherscanTx {
  blockNumber: string;
  timeStamp: string;
  hash: string;
  from: string;
  to: string;
  value: string;
  gas: string;
  gasPrice: string;
  gasUsed: string;
  isError: string;
  txreceipt_status: string;
  input: string;
  contractAddress: string;
  methodId: string;
}

/** Raw ERC20 transfer from Etherscan API */
export interface EtherscanTokenTransfer {
  blockNumber: string;
  timeStamp: string;
  hash: string;
  from: string;
  to: string;
  contractAddress: string;
  tokenName: string;
  tokenSymbol: string;
  tokenDecimal: string;
  value: string;
}

/** Raw internal transaction from Etherscan API */
export interface EtherscanInternalTx {
  blockNumber: string;
  timeStamp: string;
  hash: string;
  from: string;
  to: string;
  value: string;
  type: string;
  isError: string;
  errCode: string;
}

/** On-chain data collected for a wallet */
export interface WalletData {
  address: string;
  chain: Chain;
  ethBalance: bigint;
  transactionCount: number;
  isContract: boolean;
  normalTxs: EtherscanTx[];
  tokenTransfers: EtherscanTokenTransfer[];
  internalTxs: EtherscanInternalTx[];
  contractCreations: EtherscanTx[];
}

const CHAIN_CONFIG: Record<Chain, { apiBase: string; apiKeyEnv: string; rpcEnv: string; defaultRpc: string }> = {
  ethereum: {
    apiBase: 'https://api.etherscan.io/api',
    apiKeyEnv: 'ETHERSCAN_API_KEY',
    rpcEnv: 'ETH_RPC_URL',
    defaultRpc: 'https://eth.llamarpc.com',
  },
  base: {
    apiBase: 'https://api.basescan.org/api',
    apiKeyEnv: 'BASESCAN_API_KEY',
    rpcEnv: 'BASE_RPC_URL',
    defaultRpc: 'https://mainnet.base.org',
  },
};

/** Request queue with 200ms minimum spacing between API calls */
let lastRequestTime = 0;

async function rateLimitedGet<T>(
  url: string,
  params: Record<string, string>,
  retries = 3,
): Promise<T> {
  const now = Date.now();
  const elapsed = now - lastRequestTime;
  if (elapsed < 200) {
    await sleep(200 - elapsed);
  }
  lastRequestTime = Date.now();

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await axios.get<{ status: string; message: string; result: T }>(url, {
        params,
        timeout: 15000,
      });

      if (response.data.message === 'NOTOK' && String(response.data.result).includes('rate')) {
        const backoff = Math.pow(2, attempt) * 1000;
        await sleep(backoff);
        continue;
      }

      return response.data.result;
    } catch (err) {
      const axiosErr = err as AxiosError;
      if (axiosErr.response?.status === 429 && attempt < retries) {
        const backoff = Math.pow(2, attempt) * 1000;
        await sleep(backoff);
        continue;
      }
      if (attempt === retries) throw err;
    }
  }

  throw new Error('Max retries exceeded');
}

/** In-memory cache to avoid duplicate API calls within a session */
const cache = new Map<string, unknown>();

async function cachedFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  if (cache.has(key)) {
    return cache.get(key) as T;
  }
  const result = await fetcher();
  cache.set(key, result);
  return result;
}

/**
 * Fetches all on-chain data for a wallet address on the given chain.
 * Combines RPC calls and block explorer API responses.
 */
export async function fetchWalletData(address: string, chain: Chain): Promise<WalletData> {
  const config = CHAIN_CONFIG[chain];
  const apiKey = process.env[config.apiKeyEnv] ?? '';
  const rpcUrl = process.env[config.rpcEnv] ?? config.defaultRpc;
  const provider = new ethers.JsonRpcProvider(rpcUrl);

  const baseParams = { apikey: apiKey, address };

  const [ethBalance, transactionCount, code] = await Promise.all([
    provider.getBalance(address).catch(() => 0n),
    provider.getTransactionCount(address).catch(() => 0),
    provider.getCode(address).catch(() => '0x'),
  ]);

  const isContract = code !== '0x';

  const normalTxsRaw = await cachedFetch<EtherscanTx[] | string>(
    `${chain}:txlist:${address}`,
    () =>
      rateLimitedGet<EtherscanTx[] | string>(config.apiBase, {
        ...baseParams,
        module: 'account',
        action: 'txlist',
        startblock: '0',
        endblock: '99999999',
        sort: 'asc',
        offset: '10000',
        page: '1',
      }),
  );

  const tokenTxsRaw = await cachedFetch<EtherscanTokenTransfer[] | string>(
    `${chain}:tokentx:${address}`,
    () =>
      rateLimitedGet<EtherscanTokenTransfer[] | string>(config.apiBase, {
        ...baseParams,
        module: 'account',
        action: 'tokentx',
        startblock: '0',
        endblock: '99999999',
        sort: 'asc',
        offset: '10000',
        page: '1',
      }),
  );

  const internalTxsRaw = await cachedFetch<EtherscanInternalTx[] | string>(
    `${chain}:txlistinternal:${address}`,
    () =>
      rateLimitedGet<EtherscanInternalTx[] | string>(config.apiBase, {
        ...baseParams,
        module: 'account',
        action: 'txlistinternal',
        startblock: '0',
        endblock: '99999999',
        sort: 'asc',
        offset: '5000',
        page: '1',
      }),
  );

  const normalTxs = Array.isArray(normalTxsRaw) ? normalTxsRaw : [];
  const tokenTransfers = Array.isArray(tokenTxsRaw) ? tokenTxsRaw : [];
  const internalTxs = Array.isArray(internalTxsRaw) ? internalTxsRaw : [];

  // Contract creation txs: normal txs where `to` is empty and `contractAddress` is populated
  const contractCreations = normalTxs.filter(
    tx => (!tx.to || tx.to === '') && tx.contractAddress !== '',
  );

  return {
    address,
    chain,
    ethBalance: typeof ethBalance === 'bigint' ? ethBalance : BigInt(ethBalance),
    transactionCount,
    isContract,
    normalTxs,
    tokenTransfers,
    internalTxs,
    contractCreations,
  };
}

/**
 * Fetches wallet data from both Ethereum and Base, returning a tuple.
 * Used for cross-chain analysis.
 */
export async function fetchBothChains(
  address: string,
): Promise<[WalletData, WalletData]> {
  const [eth, base] = await Promise.all([
    fetchWalletData(address, 'ethereum'),
    fetchWalletData(address, 'base'),
  ]);
  return [eth, base];
}
