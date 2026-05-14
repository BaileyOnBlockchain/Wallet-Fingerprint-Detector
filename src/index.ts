#!/usr/bin/env node
import 'dotenv/config';
import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { fetchWalletData, fetchBothChains, Chain } from './fetcher.js';
import { analyzeWallet } from './analyzer.js';
import { buildScoringReport } from './scorer.js';
import { renderReport, renderComparison, exportReport } from './reporter.js';
import { normalizeAddress } from './utils.js';

const program = new Command();

program
  .name('fingerprint')
  .description('EVM wallet fingerprint detector — Ethereum & Base')
  .version('1.0.0');

/** Parses and validates the --chain flag */
function parseChain(val: string): Chain | 'both' {
  const lower = val.toLowerCase();
  if (lower === 'ethereum' || lower === 'eth') return 'ethereum';
  if (lower === 'base') return 'base';
  if (lower === 'both') return 'both';
  throw new Error(`Invalid chain "${val}". Use: ethereum, base, or both`);
}

program
  .command('analyze <address>')
  .description('Analyze a single wallet address')
  .option('--chain <chain>', 'Chain to analyze: ethereum | base | both', 'ethereum')
  .option('--json', 'Output raw JSON instead of formatted report')
  .option('--export <file>', 'Save report to a text file')
  .action(async (rawAddress: string, opts: { chain: string; json?: boolean; export?: string }) => {
    let address: string;

    try {
      address = normalizeAddress(rawAddress);
    } catch (err) {
      console.error(chalk.red(`✗ ${(err as Error).message}`));
      process.exit(1);
    }

    const chain = parseChain(opts.chain);
    const spinner = ora(`Fetching on-chain data for ${address}`).start();

    try {
      const dataList =
        chain === 'both'
          ? await fetchBothChains(address).then(([a, b]) => {
              spinner.text = 'Running fingerprint analysis...';
              return [a, b];
            })
          : await fetchWalletData(address, chain).then(d => {
              spinner.text = 'Running fingerprint analysis...';
              return [d];
            });

      const result = analyzeWallet(dataList);
      const scoring = buildScoringReport(result);

      spinner.succeed('Analysis complete');

      if (opts.json) {
        console.log(JSON.stringify({ result, scoring }, null, 2));
        return;
      }

      const report = renderReport(result, scoring);
      console.log(report);

      if (opts.export) {
        exportReport(result, scoring, opts.export);
        console.log(chalk.green(`✓ Report saved to ${opts.export}`));
      }
    } catch (err) {
      spinner.fail('Analysis failed');
      console.error(chalk.red((err as Error).message));
      if (process.env.DEBUG) console.error(err);
      process.exit(1);
    }
  });

program
  .command('batch <addresses...>')
  .description('Analyze multiple wallet addresses')
  .option('--chain <chain>', 'Chain to analyze: ethereum | base | both', 'ethereum')
  .option('--json', 'Output raw JSON array')
  .action(async (rawAddresses: string[], opts: { chain: string; json?: boolean }) => {
    const chain = parseChain(opts.chain);
    const results = [];

    for (const rawAddress of rawAddresses) {
      let address: string;
      try {
        address = normalizeAddress(rawAddress);
      } catch {
        console.error(chalk.red(`✗ Skipping invalid address: ${rawAddress}`));
        continue;
      }

      const spinner = ora(`[${results.length + 1}/${rawAddresses.length}] Analyzing ${address.slice(0, 10)}...`).start();

      try {
        const dataList =
          chain === 'both'
            ? await fetchBothChains(address).then(([a, b]) => [a, b])
            : await fetchWalletData(address, chain).then(d => [d]);

        const result = analyzeWallet(dataList);
        const scoring = buildScoringReport(result);

        spinner.succeed(`${address.slice(0, 10)}... → ${result.primaryType} (${result.primaryScore})`);
        results.push({ result, scoring });

        if (!opts.json) {
          console.log(renderReport(result, scoring));
          console.log(chalk.dim('─'.repeat(56)));
        }
      } catch (err) {
        spinner.fail(`Failed: ${(err as Error).message}`);
      }
    }

    if (opts.json) {
      console.log(JSON.stringify(results, null, 2));
    }
  });

program
  .command('compare <address1> <address2>')
  .description('Side-by-side comparison of two wallets')
  .option('--chain <chain>', 'Chain to analyze: ethereum | base | both', 'ethereum')
  .action(async (raw1: string, raw2: string, opts: { chain: string }) => {
    let addr1: string, addr2: string;

    try {
      addr1 = normalizeAddress(raw1);
      addr2 = normalizeAddress(raw2);
    } catch (err) {
      console.error(chalk.red(`✗ ${(err as Error).message}`));
      process.exit(1);
    }

    const chain = parseChain(opts.chain);
    const spinner = ora('Fetching data for both wallets...').start();

    try {
      const [dataList1, dataList2] = await Promise.all([
        chain === 'both'
          ? fetchBothChains(addr1).then(([a, b]) => [a, b])
          : fetchWalletData(addr1, chain).then(d => [d]),
        chain === 'both'
          ? fetchBothChains(addr2).then(([a, b]) => [a, b])
          : fetchWalletData(addr2, chain).then(d => [d]),
      ]);

      spinner.text = 'Analyzing both wallets...';

      const r1 = analyzeWallet(dataList1);
      const r2 = analyzeWallet(dataList2);
      const s1 = buildScoringReport(r1);
      const s2 = buildScoringReport(r2);

      spinner.succeed('Comparison ready');

      console.log(renderReport(r1, s1));
      console.log(renderReport(r2, s2));
      console.log(renderComparison(r1, s1, r2, s2));
    } catch (err) {
      spinner.fail('Comparison failed');
      console.error(chalk.red((err as Error).message));
      if (process.env.DEBUG) console.error(err);
      process.exit(1);
    }
  });

program.parse(process.argv);
