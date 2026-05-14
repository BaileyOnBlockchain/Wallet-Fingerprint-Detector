import { FingerprintResult, Category, ClassifierResult } from './analyzer.js';

/** Final scoring summary with composite indices */
export interface ScoringReport {
  address: string;
  primaryType: Category;
  primaryScore: number;
  primaryConfidence: string;
  secondaryType: Category | null;
  secondaryScore: number;
  secondaryConfidence: string;
  suspicionIndex: number;
  suspicionLabel: string;
  sophisticationIndex: number;
  sophisticationLabel: string;
  allScores: Record<Category, number>;
  topSignals: Array<{ label: string; category: Category; points: number; weight: number }>;
}

const SUSPICION_LABELS: Array<[number, string]> = [
  [80, 'CRITICAL'],
  [60, 'HIGH'],
  [40, 'MODERATE'],
  [20, 'LOW'],
  [0, 'MINIMAL'],
];

const SOPHISTICATION_LABELS: Array<[number, string]> = [
  [80, 'EXPERT'],
  [60, 'ADVANCED'],
  [40, 'INTERMEDIATE'],
  [20, 'BASIC'],
  [0, 'NOVICE'],
];

/**
 * Converts a FingerprintResult into a flat scoring report
 * suitable for display and JSON export.
 */
export function buildScoringReport(result: FingerprintResult): ScoringReport {
  const allScores = Object.fromEntries(
    Object.entries(result.allScores).map(([cat, r]) => [cat, r.score]),
  ) as Record<Category, number>;

  // Collect top 10 signals by points across all classifiers
  const allSignals = Object.values(result.allScores as Record<Category, ClassifierResult>)
    .flatMap(r => r.signals)
    .sort((a, b) => b.points - a.points)
    .slice(0, 10);

  const topSignals = allSignals.map(s => ({
    label: s.label,
    category: s.category,
    points: parseFloat(s.points.toFixed(1)),
    weight: s.weight,
  }));

  const suspicionLabel = getLabel(result.suspicionIndex, SUSPICION_LABELS);
  const sophisticationLabel = getLabel(result.sophisticationIndex, SOPHISTICATION_LABELS);

  return {
    address: result.address,
    primaryType: result.primaryType,
    primaryScore: result.primaryScore,
    primaryConfidence: result.primaryConfidence,
    secondaryType: result.secondaryType,
    secondaryScore: result.secondaryScore,
    secondaryConfidence: result.secondaryConfidence,
    suspicionIndex: result.suspicionIndex,
    suspicionLabel,
    sophisticationIndex: result.sophisticationIndex,
    sophisticationLabel,
    allScores,
    topSignals,
  };
}

/** Looks up the label for a score from a threshold table */
function getLabel(score: number, table: Array<[number, string]>): string {
  for (const [threshold, label] of table) {
    if (score >= threshold) return label;
  }
  return table[table.length - 1][1];
}
