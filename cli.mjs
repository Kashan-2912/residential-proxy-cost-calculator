#!/usr/bin/env node

import {
  PRICING_DATA,
  calculateProxyCosts,
  estimateGbFromRequests,
} from "./calculator.mjs"

function parseArgs(argv) {
  const args = {
    gb: null,
    pages: null,
    payload: "html",
    retry: 15,
    mode: "monthly",
    json: false,
    help: false,
  }

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    const next = argv[i + 1]
    if (flag === "--help" || flag === "-h") {
      args.help = true
    } else if (flag === "--json") {
      args.json = true
    } else if (flag === "--gb" && next) {
      args.gb = Number(next)
      i++
    } else if (flag === "--pages" && next) {
      args.pages = Number(next)
      i++
    } else if (flag === "--payload" && next) {
      args.payload = next.toLowerCase()
      i++
    } else if (flag === "--retry" && next) {
      args.retry = Number(next)
      i++
    } else if (flag === "--mode" && next) {
      args.mode = next.toLowerCase() === "payg" ? "payg" : "monthly"
      i++
    }
  }

  return args
}

function usd(n) {
  return (
    "$" +
    n.toLocaleString("en-US", {
      minimumFractionDigits: n % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })
  )
}

function pad(str, width, align = "left") {
  const s = String(str)
  if (s.length >= width) return s.slice(0, width)
  const diff = width - s.length
  return align === "right" ? " ".repeat(diff) + s : s + " ".repeat(diff)
}

function printHelp() {
  console.log(`
Residential Proxy Cost Calculator (2027)
Interactive web version: https://itzkashan.dev/tools/residential-proxy-cost-calculator

Usage:
  node cli.mjs [options]

Options:
  --gb <number>        Monthly base residential bandwidth in GB (default: 100)
  --pages <number>     Estimate GB from monthly page/API request count
  --payload <preset>   Page weight for --pages: json (150KB), html (500KB), js (2200KB), or custom KB number
  --retry <percent>    Extra bandwidth overhead % from anti-bot retries (default: 15)
  --mode <type>        Billing style: monthly | payg (default: monthly)
  --json               Output machine-readable JSON
  -h, --help           Show this help menu

Examples:
  node cli.mjs --gb 100 --retry 15 --mode monthly
  node cli.mjs --pages 100000 --payload js --retry 30 --mode payg
`)
}

const args = parseArgs(process.argv.slice(2))

if (args.help) {
  printHelp()
  process.exit(0)
}

let baseGb = args.gb ?? 100
let payloadKb = null

if (args.pages && args.pages > 0) {
  payloadKb =
    PRICING_DATA.payloadPresetsKb[args.payload] ?? (Number(args.payload) || 500)
  baseGb = estimateGbFromRequests(args.pages, payloadKb)
}

const result = calculateProxyCosts(baseGb, args.retry, args.mode)

if (args.json) {
  console.log(JSON.stringify(result, null, 2))
  process.exit(0)
}

console.log("")
console.log("Residential Proxy Cost Calculator (2027)")
console.log("--------------------------------------------------------------------------------")
if (args.pages) {
  console.log(
    `Workload : ${args.pages.toLocaleString("en-US")} pages/mo @ ${payloadKb} KB/req -> ${result.baseGb} GB base`
  )
} else {
  console.log(`Workload : ${result.baseGb} GB base residential traffic`)
}
console.log(
  `Overhead : +${result.retryPercent}% retries (+${result.retryGb} GB) -> ${result.billableGb} GB billable [${result.billingMode.toUpperCase()}]`
)
console.log("--------------------------------------------------------------------------------")

const header =
  pad("Provider", 22) +
  pad("Pool", 16) +
  pad("Eff $/GB", 10, "right") +
  pad(result.billingMode === "payg" ? "PAYG Total" : "USD / mo", 12, "right") +
  pad("vs Bright Data", 16, "right")
console.log(header)
console.log("--------------------------------------------------------------------------------")

for (const row of result.rows) {
  const diff = row.totalCost - result.brightData.totalCost
  const delta =
    row.id === "brightdata"
      ? "Baseline"
      : diff === 0
        ? "Same"
        : diff < 0
          ? `${usd(Math.abs(diff))} less`
          : `${usd(diff)} more`

  console.log(
    pad(row.name, 22) +
      pad(row.poolSize, 16) +
      pad(usd(row.effectiveRate), 10, "right") +
      pad(usd(row.totalCost), 12, "right") +
      pad(delta, 16, "right")
  )
}

console.log("--------------------------------------------------------------------------------")
console.log(
  `Lowest cost : ${result.cheapest.name} at ${usd(result.cheapest.totalCost)} (saves ${usd(result.savingsVsBrightData)} / ${result.savingsPercent}% vs Bright Data)`
)
if (args.pages) {
  const per1k = (result.cheapest.totalCost / args.pages) * 1000
  console.log(`Est / 1k pg : ${usd(per1k)} using ${result.cheapest.name}`)
}
console.log(
  "Web UI      : https://itzkashan.dev/tools/residential-proxy-cost-calculator"
)
console.log(
  "Full Guide  : https://itzkashan.dev/blog/best-bright-data-alternatives"
)
console.log("")
