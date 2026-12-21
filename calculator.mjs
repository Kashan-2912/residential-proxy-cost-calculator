import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const pricingPath = fileURLToPath(new URL("./pricing-2027.json", import.meta.url))
export const PRICING_DATA = JSON.parse(readFileSync(pricingPath, "utf8"))

function round2(n) {
  return Math.round(n * 100) / 100
}

function quoteFromMonthlyTiers(gb, tiers, paygRate) {
  const candidates = [
    {
      totalCost: round2(gb * paygRate),
      effectiveRate: round2(paygRate),
      planLabel: `PAYG ($${paygRate.toFixed(2)}/GB)`,
    },
  ]

  const coveringTier = tiers.find((t) => t.gb >= gb)
  if (coveringTier) {
    candidates.push({
      totalCost: round2(coveringTier.price),
      effectiveRate: round2(coveringTier.price / gb),
      planLabel: coveringTier.label,
    })
  }

  let lowerTier
  for (const tier of tiers) {
    if (tier.gb <= gb) lowerTier = tier
  }

  if (lowerTier) {
    const tierRate = lowerTier.price / lowerTier.gb
    const extraGb = gb - lowerTier.gb
    const total = round2(lowerTier.price + extraGb * tierRate)
    candidates.push({
      totalCost: total,
      effectiveRate: round2(total / gb),
      planLabel:
        extraGb === 0
          ? lowerTier.label
          : `${lowerTier.gb} GB plan + ${extraGb} GB extra ($${tierRate.toFixed(2)}/GB)`,
    })
  }

  candidates.sort((a, b) => a.totalCost - b.totalCost)
  return candidates[0]
}

function quoteIproyal(gb, brackets) {
  const match = brackets.find((b) => gb >= b.minGb) ?? brackets[brackets.length - 1]
  return {
    totalCost: round2(gb * match.rate),
    effectiveRate: match.rate,
    planLabel: match.label,
  }
}

/**
 * Estimate monthly bandwidth in GB from total requests and average payload size in KB.
 */
export function estimateGbFromRequests(requestsPerMonth, payloadKb = 500) {
  const gb = (requestsPerMonth * payloadKb) / (1024 * 1024)
  return Math.max(1, Math.ceil(gb * 10) / 10)
}

/**
 * Calculate 2027 residential proxy invoices across 5 major providers.
 * @param {number} baseGbInput - Base bandwidth in GB (before retries)
 * @param {number} retryPercent - Extra traffic overhead % caused by anti-bot blocks/retries
 * @param {"monthly" | "payg"} billingMode - Monthly subscription vs Pay-as-you-go
 */
export function calculateProxyCosts(
  baseGbInput = 100,
  retryPercent = 15,
  billingMode = "monthly"
) {
  const baseGb = Math.max(1, Number(baseGbInput) || 1)
  const retry = Math.max(0, Number(retryPercent) || 0)
  const retryGb = round2(baseGb * (retry / 100))
  const billableGb = Math.max(1, Math.ceil(baseGb + retryGb))

  const rows = Object.entries(PRICING_DATA.providers).map(([id, provider]) => {
    let quote
    if (provider.paygOnly) {
      quote = quoteIproyal(billableGb, provider.paygBrackets)
    } else if (billingMode === "payg") {
      quote = {
        totalCost: round2(billableGb * provider.paygRate),
        effectiveRate: provider.paygRate,
        planLabel: `PAYG ($${provider.paygRate.toFixed(2)}/GB)`,
      }
    } else {
      quote = quoteFromMonthlyTiers(
        billableGb,
        provider.monthlyTiers,
        provider.paygRate
      )
    }

    return {
      id,
      name: provider.name,
      poolSize: provider.poolSize,
      kyc: provider.kyc,
      rollover: provider.rollover,
      ...quote,
    }
  })

  rows.sort((a, b) => a.totalCost - b.totalCost)

  const cheapest = rows[0]
  const brightData =
    rows.find((r) => r.id === "brightdata") ?? rows[rows.length - 1]
  const savingsVsBrightData = round2(
    Math.max(0, brightData.totalCost - cheapest.totalCost)
  )
  const savingsPercent =
    brightData.totalCost > 0
      ? Math.round((savingsVsBrightData / brightData.totalCost) * 100)
      : 0

  return {
    baseGb: round2(baseGb),
    retryPercent: retry,
    retryGb,
    billableGb,
    billingMode,
    rows,
    cheapest,
    brightData,
    savingsVsBrightData,
    savingsPercent,
  }
}
