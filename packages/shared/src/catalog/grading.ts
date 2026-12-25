export const GRADING_COMPANIES = ['PSA', 'BGS', 'CGC', 'TAG', 'ACE'] as const

export type GradingCompany = (typeof GRADING_COMPANIES)[number]

const BASE_GRADES = ['10', '9.5', '9', '8.5', '8', '7.5', '7', '6.5', '6', '5', '4', '3', '2', '1'] as const

export function isGradingCompany(value: unknown): value is GradingCompany {
  return typeof value === 'string' && (GRADING_COMPANIES as readonly string[]).includes(value)
}

export function gradesFor(company: GradingCompany): string[] {
  if (company === 'CGC') return ['Pristine 10', ...BASE_GRADES]
  if (company === 'BGS') return ['Black Label 10', ...BASE_GRADES]
  return [...BASE_GRADES]
}

export function gradeBadge(company: string | null | undefined, grade: string | null | undefined): string | null {
  if (!company || !grade) return null
  return `${company} ${grade}`
}

export function sameSlab(
  left: { grading_company?: string | null; grade?: string | null },
  right: { gradingCompany?: string | null; grade?: string | null },
): boolean {
  return (left.grading_company ?? null) === (right.gradingCompany ?? null) && (left.grade ?? null) === (right.grade ?? null)
}
