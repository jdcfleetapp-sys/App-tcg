/**
 * Número impreso de las cartas que Celebrations y 30th Classic Collection volvieron a imprimir tal cual.
 * Con solo ese número no se sabe si la carta es la original o la reimpresión.
 */
export const REPRINTED_NUMBERS: ReadonlySet<string> = new Set(
  (
    // Celebrations Classic Collection
    '2/102 4/102 15/102 73/102 8/82 15/82 15/132 20/111 66/64 9/95 86/109 88/92 93/101 17/17 15/106 109/111 145/147 ' +
    '107/123 113/114 114/114 54/99 97/146 76/108 60/145 ' +
    // 30th Classic Collection
    '58/102 18/132 69/132 25/111 106/105 149/147 5/109 19/109 108/115 11/113 106/106 43/146 47/127 94/102 99/102 100/102 ' +
    '101/101 85/124 11/101 106/160 41/122 89/149 57/111 33/181 138/202 50/185 114/264 123/172 203/193'
  ).split(' '),
)
