export interface DiffToken {
  type: "equal" | "removed" | "added";
  value: string;
}

function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/[.,!?;:"'()[\]{}।]/g, "");
}

/**
 * Lightweight LCS word-level diff so learners immediately spot what changed
 * between their spoken sentence and the corrected natural sentence.
 */
export function computeWordDiff(original: string, corrected: string): DiffToken[] {
  const a = original.trim().split(/\s+/).filter(Boolean);
  const b = corrected.trim().split(/\s+/).filter(Boolean);

  if (a.length === 0) {
    return b.map((value) => ({ type: "added", value }));
  }
  if (b.length === 0) {
    return a.map((value) => ({ type: "removed", value }));
  }

  // Guard huge inputs against O(N*M) allocation.
  if (a.length * b.length > 2500) {
    return [
      { type: "removed", value: original.trim() },
      { type: "added", value: corrected.trim() },
    ];
  }

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = m - 1; i >= 0; i--) {
    const ai = normalizeWord(a[i]);
    for (let j = n - 1; j >= 0; j--) {
      if (ai && ai === normalizeWord(b[j])) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const tokens: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (normalizeWord(a[i]) && normalizeWord(a[i]) === normalizeWord(b[j])) {
      tokens.push({ type: "equal", value: b[j] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ type: "removed", value: a[i] });
      i++;
    } else {
      tokens.push({ type: "added", value: b[j] });
      j++;
    }
  }

  while (i < m) {
    tokens.push({ type: "removed", value: a[i++] });
  }
  while (j < n) {
    tokens.push({ type: "added", value: b[j++] });
  }

  return tokens;
}
