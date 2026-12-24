import type { Transaction } from '../types/models'

export interface GatewaySummary {
  gateway: string
  paidCount: number
  grossAmount: number
  platformIncome: number
}

export interface FinancePeriodSummary {
  monthKey: string
  grossRevenue: number
  doctorPayoutShare: number
  platformNetIncome: number
  refundedAmount: number
  pendingAmount: number
  paidCount: number
  refundedCount: number
  pendingCount: number
  failedCount: number
  totalAttempts: number
  consultationGross: number
  consultationIncome: number
  rescheduleGross: number
  rescheduleIncome: number
  avgTicketSize: number
  collectionRatePct: number
  momPlatformGrowthPct: number | null
  gatewayBreakdown: GatewaySummary[]
}

export interface MonthlyIncomeReport {
  monthsDesc: FinancePeriodSummary[]
  monthsAsc: FinancePeriodSummary[]
  overall: FinancePeriodSummary
}

interface PeriodAccumulator {
  monthKey: string
  grossRevenue: number
  doctorPayoutShare: number
  platformNetIncome: number
  refundedAmount: number
  pendingAmount: number
  paidCount: number
  refundedCount: number
  pendingCount: number
  failedCount: number
  totalAttempts: number
  consultationGross: number
  consultationIncome: number
  rescheduleGross: number
  rescheduleIncome: number
  gateways: Map<string, GatewaySummary>
}

export function extractTransactionMonthKey(rawDate: string | undefined | null): string | null {
  if (!rawDate) return null
  const match = rawDate.trim().match(/^(\d{4})-(\d{2})/)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return null
  }
  return `${match[1]}-${match[2]}`
}

export function formatMonthLabel(
  monthKey: string,
  language: 'en' | 'bn' = 'en',
  format: 'long' | 'short' = 'long'
): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/)
  if (!match) return monthKey
  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  if (monthIndex < 0 || monthIndex > 11) return monthKey
  const date = new Date(Date.UTC(year, monthIndex, 1))
  const locale = language === 'bn' ? 'bn-BD' : 'en-US'
  return new Intl.DateTimeFormat(locale, {
    month: format,
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

function createAccumulator(monthKey: string): PeriodAccumulator {
  return {
    monthKey,
    grossRevenue: 0,
    doctorPayoutShare: 0,
    platformNetIncome: 0,
    refundedAmount: 0,
    pendingAmount: 0,
    paidCount: 0,
    refundedCount: 0,
    pendingCount: 0,
    failedCount: 0,
    totalAttempts: 0,
    consultationGross: 0,
    consultationIncome: 0,
    rescheduleGross: 0,
    rescheduleIncome: 0,
    gateways: new Map<string, GatewaySummary>(),
  }
}

function addTransactionToAccumulator(acc: PeriodAccumulator, txn: Transaction): void {
  acc.totalAttempts += 1

  if (txn.status === 'PAID') {
    acc.paidCount += 1
    acc.grossRevenue += txn.totalAmount
    acc.doctorPayoutShare += txn.doctorShare
    acc.platformNetIncome += txn.platformFee

    if (txn.eventType === 'RESCHEDULING_FEE') {
      acc.rescheduleGross += txn.totalAmount
      acc.rescheduleIncome += txn.platformFee
    } else {
      acc.consultationGross += txn.totalAmount
      acc.consultationIncome += txn.platformFee
    }

    const gateway = txn.paymentMethod || 'Other'
    const existing = acc.gateways.get(gateway) ?? {
      gateway,
      paidCount: 0,
      grossAmount: 0,
      platformIncome: 0,
    }
    existing.paidCount += 1
    existing.grossAmount += txn.totalAmount
    existing.platformIncome += txn.platformFee
    acc.gateways.set(gateway, existing)
    return
  }

  if (txn.status === 'REFUNDED' || txn.status === 'CREDITED') {
    acc.refundedCount += 1
    acc.refundedAmount += txn.totalAmount
    return
  }

  if (txn.status === 'PENDING') {
    acc.pendingCount += 1
    acc.pendingAmount += txn.totalAmount
    return
  }

  if (txn.status === 'FAILED') {
    acc.failedCount += 1
  }
}

function finalizeAccumulator(
  acc: PeriodAccumulator,
  momPlatformGrowthPct: number | null
): FinancePeriodSummary {
  const settledAndFailed = acc.paidCount + acc.failedCount
  const collectionRatePct =
    settledAndFailed > 0 ? Math.round((acc.paidCount / settledAndFailed) * 100) : 100

  return {
    monthKey: acc.monthKey,
    grossRevenue: acc.grossRevenue,
    doctorPayoutShare: acc.doctorPayoutShare,
    platformNetIncome: acc.platformNetIncome,
    refundedAmount: acc.refundedAmount,
    pendingAmount: acc.pendingAmount,
    paidCount: acc.paidCount,
    refundedCount: acc.refundedCount,
    pendingCount: acc.pendingCount,
    failedCount: acc.failedCount,
    totalAttempts: acc.totalAttempts,
    consultationGross: acc.consultationGross,
    consultationIncome: acc.consultationIncome,
    rescheduleGross: acc.rescheduleGross,
    rescheduleIncome: acc.rescheduleIncome,
    avgTicketSize: acc.paidCount > 0 ? Math.round(acc.grossRevenue / acc.paidCount) : 0,
    collectionRatePct,
    momPlatformGrowthPct,
    gatewayBreakdown: Array.from(acc.gateways.values()).sort(
      (a, b) => b.grossAmount - a.grossAmount
    ),
  }
}

export function buildMonthlyIncomeReport(transactions: Transaction[]): MonthlyIncomeReport {
  const overallAcc = createAccumulator('all')
  const monthlyMap = new Map<string, PeriodAccumulator>()

  for (const txn of transactions) {
    addTransactionToAccumulator(overallAcc, txn)
    const monthKey = extractTransactionMonthKey(txn.date)
    if (!monthKey) continue
    let bucket = monthlyMap.get(monthKey)
    if (!bucket) {
      bucket = createAccumulator(monthKey)
      monthlyMap.set(monthKey, bucket)
    }
    addTransactionToAccumulator(bucket, txn)
  }

  const sortedAsc = Array.from(monthlyMap.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  )

  const monthsAsc: FinancePeriodSummary[] = sortedAsc.map((acc, index) => {
    let momGrowth: number | null = null
    if (index > 0) {
      const prevNet = sortedAsc[index - 1].platformNetIncome
      if (prevNet > 0) {
        momGrowth = Math.round(((acc.platformNetIncome - prevNet) / prevNet) * 1000) / 10
      } else if (acc.platformNetIncome > 0) {
        momGrowth = 100
      } else {
        momGrowth = 0
      }
    }
    return finalizeAccumulator(acc, momGrowth)
  })

  const monthsDesc = [...monthsAsc].reverse()
  const overall = finalizeAccumulator(overallAcc, null)

  return {
    monthsDesc,
    monthsAsc: monthsAsc.slice(-12),
    overall,
  }
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return `"${neutralized.replace(/"/g, '""')}"`
}

export function buildMonthlyIncomeCsv(
  transactions: Transaction[],
  selectedMonth: string | 'all',
  report: MonthlyIncomeReport
): string {
  const scopedMonths =
    selectedMonth === 'all'
      ? report.monthsDesc
      : report.monthsDesc.filter((m) => m.monthKey === selectedMonth)

  const scopedTransactions =
    selectedMonth === 'all'
      ? transactions
      : transactions.filter((t) => extractTransactionMonthKey(t.date) === selectedMonth)

  const lines: string[] = []
  lines.push(
    [
      'Month',
      'Settled Orders',
      'Gross Inflow (BDT)',
      'Doctor Share 75% (BDT)',
      'MeetDoc Platform Income 25% (BDT)',
      'Refunded/Credited (BDT)',
      'Pending Escrow (BDT)',
      'Failed Attempts',
      'MoM Income Growth (%)',
    ]
      .map(escapeCsvCell)
      .join(',')
  )

  for (const m of scopedMonths) {
    lines.push(
      [
        formatMonthLabel(m.monthKey, 'en', 'long'),
        m.paidCount,
        m.grossRevenue,
        m.doctorPayoutShare,
        m.platformNetIncome,
        m.refundedAmount,
        m.pendingAmount,
        m.failedCount,
        m.momPlatformGrowthPct === null ? 'N/A' : `${m.momPlatformGrowthPct}%`,
      ]
        .map(escapeCsvCell)
        .join(',')
    )
  }

  lines.push('')
  lines.push(
    [
      'Transaction ID',
      'Appointment ID',
      'Date',
      'Patient',
      'Doctor',
      'Event Type',
      'Gateway',
      'Gateway Ref',
      'Status',
      'Gross (BDT)',
      'Doctor Share (BDT)',
      'Platform Income (BDT)',
    ]
      .map(escapeCsvCell)
      .join(',')
  )

  for (const t of scopedTransactions) {
    lines.push(
      [
        t.customId || t.id,
        t.appointmentCustomId || t.appointmentId,
        t.date,
        t.patientName,
        t.doctorName,
        t.eventType || 'INITIAL_BOOKING',
        t.paymentMethod,
        t.transactionReference || '',
        t.status,
        t.totalAmount,
        t.doctorShare,
        t.platformFee,
      ]
        .map(escapeCsvCell)
        .join(',')
    )
  }

  return lines.join('\n')
}
