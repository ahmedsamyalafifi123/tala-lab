// ============================================================================
// LAB TEST UTILITY FUNCTIONS
// ============================================================================

import type { ResultFlag, LabTest, GroupedTests, TestGroup } from '@/types/results';

/**
 * Everything the UI needs to render a flag, in one table.
 *
 * Adding a flag here is the whole change: the accessors below and the print
 * and export renderers all read from this.
 */
const FLAG_DISPLAY: Record<ResultFlag, { color: string; icon: string; label: string }> = {
  normal: {
    color: 'text-green-600 bg-green-50 border-green-200',
    icon: '✓',
    label: 'Normal',
  },
  moderate: {
    color: 'text-orange-600 bg-orange-50 border-orange-200',
    icon: '!',
    label: 'Moderate',
  },
  high: {
    color: 'text-yellow-600 bg-yellow-50 border-yellow-200',
    icon: '↑',
    label: 'High',
  },
  low: {
    color: 'text-yellow-600 bg-yellow-50 border-yellow-200',
    icon: '↓',
    label: 'Low',
  },
  very_high: {
    color: 'text-red-600 bg-red-50 border-red-200',
    icon: '⚠↑',
    label: 'Very High',
  },
  very_low: {
    color: 'text-red-600 bg-red-50 border-red-200',
    icon: '⚠↓',
    label: 'Very Low',
  },
  detection_limit: {
    color: 'text-slate-600 bg-slate-50 border-slate-200',
    icon: 'DL',
    label: 'Detection Limit',
  },
  under_detection_limit: {
    color: 'text-slate-600 bg-slate-50 border-slate-200',
    icon: '<DL',
    label: 'Under Detection Limit',
  },
};

/** Every flag a user may pick by hand, in the order the status picker lists them. */
export const FLAG_ORDER: ResultFlag[] = [
  'normal',
  'moderate',
  'high',
  'low',
  'very_high',
  'very_low',
  'detection_limit',
  'under_detection_limit',
];

const UNKNOWN_FLAG = {
  color: 'text-gray-600 bg-gray-50 border-gray-200',
  icon: '',
  label: '',
};

/** Tailwind classes for a flag. */
export function getFlagColor(flag: ResultFlag): string {
  return (FLAG_DISPLAY[flag] ?? UNKNOWN_FLAG).color;
}

/** Short glyph shown inside the result field. */
export function getFlagIcon(flag: ResultFlag): string {
  return (FLAG_DISPLAY[flag] ?? UNKNOWN_FLAG).icon;
}

/** English label for a flag. */
export function getFlagLabel(flag: ResultFlag): string {
  return (FLAG_DISPLAY[flag] ?? UNKNOWN_FLAG).label;
}

/** Flags that mark a result as needing attention, for print emphasis. */
export function isAbnormalFlag(flag: ResultFlag): boolean {
  return (
    flag !== 'normal' &&
    flag !== 'detection_limit' &&
    flag !== 'under_detection_limit' &&
    flag in FLAG_DISPLAY
  );
}

/**
 * Group tests by category
 * @param tests - Array of lab tests
 * @param categoryOrder - Optional lab-test-categories to order the groups by
 *   their display_order. Categories not present fall back to the end.
 * @returns Tests grouped by category
 */
export function groupTestsByCategory(
  tests: LabTest[],
  categoryOrder?: Array<{ value: string; display_order: number }>
): GroupedTests {
  const grouped = tests.reduce((acc, test) => {
    if (!acc[test.category]) {
      acc[test.category] = [];
    }
    acc[test.category].push(test);
    return acc;
  }, {} as GroupedTests);

  if (!categoryOrder?.length) return grouped;

  const orderOf = new Map(categoryOrder.map((c) => [c.value, c.display_order]));
  const ordered: GroupedTests = {};
  Object.keys(grouped)
    .sort((a, b) => (orderOf.get(a) ?? Infinity) - (orderOf.get(b) ?? Infinity))
    .forEach((cat) => {
      ordered[cat] = grouped[cat];
    });
  return ordered;
}

/**
 * Sort tests by display order
 * @param tests - Array of lab tests
 * @returns Sorted array
 */
export function sortTestsByOrder(tests: LabTest[]): LabTest[] {
  return [...tests].sort(
    (a, b) => a.display_order - b.display_order || a.uuid.localeCompare(b.uuid)
  );
}

/**
 * Parse numeric value from string (handles Arabic numerals)
 * @param value - String value to parse
 * @returns Parsed number or NaN
 */
export function parseTestValue(value: string): number {
  // Replace Arabic numerals with English
  const englishValue = value
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString());

  return parseFloat(englishValue);
}

/**
 * Format test value for display
 * @param value - Numeric value
 * @param unit - Unit of measurement
 * @returns Formatted string
 */
export function formatTestValue(value: number | string, unit?: string): string {
  const numValue = typeof value === 'string' ? parseFloat(value) : value;

  if (isNaN(numValue)) {
    return '-';
  }

  // Format with 2 decimal places if needed
  const formatted = numValue % 1 === 0
    ? numValue.toString()
    : numValue.toFixed(2);

  return unit ? `${formatted} ${unit}` : formatted;
}

/**
 * Check if a test is in a group
 * @param testCode - Test code to check
 * @param groupTestCodes - Array of test codes in the group
 * @returns True if test is in group
 */
export function isTestInGroup(testCode: string, groupTestCodes: string[]): boolean {
  return groupTestCodes.includes(testCode);
}

/**
 * Get all tests from selected groups
 * @param selectedGroups - Array of selected group codes
 * @param allGroups - All available test groups
 * @returns Set of test codes
 */
export function getTestsFromGroups(
  selectedGroups: string[],
  allGroups: Pick<TestGroup, "group_code" | "test_codes">[]
): Set<string> {
  const testCodes = new Set<string>();

  selectedGroups.forEach((groupCode) => {
    const group = allGroups.find((g) => g.group_code === groupCode);
    if (group) {
      group.test_codes.forEach((code: string) => testCodes.add(code));
    }
  });

  return testCodes;
}
