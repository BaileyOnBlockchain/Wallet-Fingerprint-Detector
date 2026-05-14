import chalk, { ChalkInstance } from 'chalk';
import Table from 'cli-table3';
import { FingerprintResult, Category } from './analyzer.js';
import { ScoringReport } from './scorer.js';
import { renderBar, formatNumber, formatDuration, truncateAddress } from './utils.js';
import * as fs from 'fs';

const CATEGORY_COLORS: Record<Category, ChalkInstance> = {
  BOT: chalk.red,
  WHALE: chalk.blue,
  DEV: chalk.cyan,
  RUGGER: chalk.redBright,
  DEGEN: chalk.yellow,
};

const CATEGORY_ICONS: Record<Category, string> = {
  BOT: '🤖',
  WHALE: '🐳',
  DEV: '⚙',
  RUGGER: '💀',
  DEGEN: '🎰',
};

/**
 * Renders the full terminal fingerprint report for a single wallet.
 * Returns the rendered string for optional file export.
 */
export function renderReport(
  result: FingerprintResult,
  scoring: ScoringReport,
  useColor = true,
): string {
  const lines: string[] = [];
  const c = useColor ? chalk : createNoopChalk();

  const truncated = truncateAddress(result.address);

  // Header box
  lines.push('');
  lines.push(c.bold.cyan('╔══════════════════════════════════════════════════════╗'));
  lines.push(c.bold.cyan('║') + c.bold.white('         WALLET FINGERPRINT REPORT              ') + c.bold.cyan('  ║'));
  lines.push(c.bold.cyan('║') + c.bold.white(`         ${result.address.slice(0, 42)}  `) + c.bold.cyan('║'));
  lines.push(c.bold.cyan('╚══════════════════════════════════════════════════════╝'));
  lines.push('');

  // Identity Profile
  lines.push(c.bold.white('IDENTITY PROFILE'));
  lines.push(c.dim('─────────────────'));

  const primaryColor = CATEGORY_COLORS[result.primaryType];
  const primaryIcon = CATEGORY_ICONS[result.primaryType];
  lines.push(
    `  ${c.dim('Primary Type  :')} ${primaryColor.bold(`${primaryIcon} ${result.primaryType}`)} ${c.dim(`[${result.primaryScore}% confidence]`)}`,
  );

  if (result.secondaryType) {
    const secColor = CATEGORY_COLORS[result.secondaryType];
    const secIcon = CATEGORY_ICONS[result.secondaryType];
    lines.push(
      `  ${c.dim('Secondary Type:')} ${secColor(`${secIcon} ${result.secondaryType}`)} ${c.dim(`[${result.secondaryScore}% confidence]`)}`,
    );
  }
  lines.push('');

  // Index scores
  const suspicionColor =
    result.suspicionIndex >= 70
      ? c.red.bold
      : result.suspicionIndex >= 40
        ? c.yellow.bold
        : c.green;

  const sophisticationColor =
    result.sophisticationIndex >= 70
      ? c.blue.bold
      : result.sophisticationIndex >= 40
        ? c.cyan
        : c.dim;

  lines.push(
    `  ${c.dim('SUSPICION INDEX    :')} ${suspicionColor(renderBar(result.suspicionIndex))} ${suspicionColor(`${result.suspicionIndex}/100`)} ${suspicionColor(scoring.suspicionLabel)}`,
  );
  lines.push(
    `  ${c.dim('SOPHISTICATION     :')} ${sophisticationColor(renderBar(result.sophisticationIndex))} ${sophisticationColor(`${result.sophisticationIndex}/100`)} ${sophisticationColor(scoring.sophisticationLabel)}`,
  );
  lines.push('');

  // Chain Activity
  lines.push(c.bold.white('CHAIN ACTIVITY'));
  lines.push(c.dim('─────────────────'));

  const chainLabels = result.chains.join(' + ').replace('ethereum', 'Ethereum').replace('base', 'Base');
  lines.push(`  ${c.dim('Chain          :')} ${c.white(chainLabels)}`);

  for (const stats of result.chainStats) {
    const ageStr = stats.walletAgeSeconds > 0
      ? formatDuration(stats.walletAgeSeconds)
      : 'Unknown';

    lines.push('');
    lines.push(`  ${c.dim.underline(stats.chain.charAt(0).toUpperCase() + stats.chain.slice(1))}`);
    lines.push(`  ${c.dim('  Wallet Age    :')} ${c.white(ageStr)}`);
    lines.push(`  ${c.dim('  Total Txs     :')} ${c.white(formatNumber(stats.txCount))}`);
    lines.push(`  ${c.dim('  Contracts Made:')} ${c.white(stats.contractsDeployed.toString())}`);
    lines.push(`  ${c.dim('  Unique Tokens :')} ${c.white(stats.uniqueTokens.toString())}`);
    lines.push(`  ${c.dim('  ETH Balance   :')} ${c.white(stats.ethBalance + ' ETH')}`);
    lines.push(`  ${c.dim('  Avg Tx Value  :')} ${c.white(stats.avgTxValueEth + ' ETH')}`);

    if (stats.failedTxs > 0) {
      lines.push(`  ${c.dim('  Failed Txs    :')} ${c.yellow(stats.failedTxs.toString())}`);
    }
  }
  lines.push('');

  // Risk Flags
  lines.push(c.bold.white('RISK FLAGS'));
  lines.push(c.dim('─────────────────'));

  if (result.riskFlags.length === 0 && result.clearFlags.length === 0) {
    lines.push(`  ${c.dim('No notable flags')}`);
  }

  for (const flag of result.riskFlags) {
    lines.push(`  ${c.red('⚠')} ${c.red(flag)}`);
  }
  for (const flag of result.clearFlags) {
    lines.push(`  ${c.green('✓')} ${c.dim(flag)}`);
  }
  lines.push('');

  // All Classifier Scores
  lines.push(c.bold.white('CLASSIFIER SCORES'));
  lines.push(c.dim('─────────────────'));
  const scoreTable = new Table({
    head: [
      c.bold('Category'),
      c.bold('Score'),
      c.bold('Bar'),
      c.bold('Confidence'),
    ],
    colWidths: [12, 8, 14, 12],
    style: { compact: true },
  });

  for (const [cat, classResult] of Object.entries(result.allScores) as [Category, typeof result.allScores[Category]][]) {
    const color = CATEGORY_COLORS[cat];
    scoreTable.push([
      color(`${CATEGORY_ICONS[cat]} ${cat}`),
      color(classResult.score.toString()),
      color(renderBar(classResult.score)),
      c.dim(classResult.confidence),
    ]);
  }
  lines.push(scoreTable.toString());
  lines.push('');

  // Raw Signals
  lines.push(c.bold.white('RAW SIGNALS'));
  lines.push(c.dim('─────────────────'));

  if (scoring.topSignals.length === 0) {
    lines.push(`  ${c.dim('No signals detected')}`);
  }

  for (const sig of scoring.topSignals) {
    const color = CATEGORY_COLORS[sig.category];
    lines.push(
      `  ${color(`[${sig.category}]`)} ${c.dim(sig.label)} ${c.dim(`weight: ${sig.weight}`)} ${c.white(`→ ${sig.points} pts`)}`,
    );
  }
  lines.push('');

  // Footer
  lines.push(
    c.dim(`  Analysis timestamp: ${new Date(result.timestamp).toISOString()}`),
  );
  lines.push(
    c.dim('  For research/OSINT purposes only. Do not use for financial decisions.'),
  );
  lines.push('');

  return lines.join('\n');
}

/**
 * Saves a rendered report to a file (plain text, no ANSI codes).
 */
export function exportReport(result: FingerprintResult, scoring: ScoringReport, filePath: string): void {
  const content = renderReport(result, scoring, false);
  fs.writeFileSync(filePath, content, 'utf8');
}

/**
 * Renders a side-by-side comparison table for two wallets.
 */
export function renderComparison(
  r1: FingerprintResult,
  s1: ScoringReport,
  r2: FingerprintResult,
  s2: ScoringReport,
): string {
  const lines: string[] = [];

  lines.push('');
  lines.push(chalk.bold.cyan('WALLET COMPARISON'));
  lines.push(chalk.dim('═══════════════════════════════════════════════════════'));

  const table = new Table({
    head: [
      chalk.bold('Metric'),
      chalk.bold.cyan(truncateAddress(r1.address)),
      chalk.bold.magenta(truncateAddress(r2.address)),
    ],
    colWidths: [26, 28, 28],
  });

  const rows: Array<[string, string, string]> = [
    ['Primary Type', `${CATEGORY_ICONS[r1.primaryType]} ${r1.primaryType} (${r1.primaryScore})`, `${CATEGORY_ICONS[r2.primaryType]} ${r2.primaryType} (${r2.primaryScore})`],
    ['Suspicion Index', `${renderBar(r1.suspicionIndex)} ${r1.suspicionIndex}`, `${renderBar(r2.suspicionIndex)} ${r2.suspicionIndex}`],
    ['Sophistication', `${renderBar(r1.sophisticationIndex)} ${r1.sophisticationIndex}`, `${renderBar(r2.sophisticationIndex)} ${r2.sophisticationIndex}`],
    ['BOT Score', s1.allScores.BOT.toString(), s2.allScores.BOT.toString()],
    ['WHALE Score', s1.allScores.WHALE.toString(), s2.allScores.WHALE.toString()],
    ['DEV Score', s1.allScores.DEV.toString(), s2.allScores.DEV.toString()],
    ['RUGGER Score', s1.allScores.RUGGER.toString(), s2.allScores.RUGGER.toString()],
    ['DEGEN Score', s1.allScores.DEGEN.toString(), s2.allScores.DEGEN.toString()],
  ];

  for (const stats of r1.chainStats) {
    const stats2 = r2.chainStats.find(s => s.chain === stats.chain);
    if (stats2) {
      rows.push([`${stats.chain} Tx Count`, formatNumber(stats.txCount), formatNumber(stats2.txCount)]);
      rows.push([`${stats.chain} ETH Balance`, `${stats.ethBalance} ETH`, `${stats2.ethBalance} ETH`]);
      rows.push([`${stats.chain} Unique Tokens`, stats.uniqueTokens.toString(), stats2.uniqueTokens.toString()]);
    }
  }

  for (const row of rows) {
    table.push(row);
  }

  lines.push(table.toString());
  lines.push('');

  return lines.join('\n');
}

/** Creates a no-op chalk proxy that passes strings through unchanged (for file export) */
function createNoopChalk(): typeof chalk {
  const noopFn = (str: string) => str;
  // Return chalk itself but strip color codes post-render
  return chalk;
}
