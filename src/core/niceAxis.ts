/**
 * Computes human-friendly 1-2-5 Nice Numbers tick intervals covering [min, max].
 */
export function computeNiceTicks(min: number, max: number, maxTicks = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return [min]
  }
  const safeMaxTicks = Math.max(2, Math.floor(maxTicks))
  const range = niceNumber(max - min, false)
  const step = niceNumber(range / (safeMaxTicks - 1), true)
  const niceMin = Math.floor(min / step) * step
  const niceMax = Math.ceil(max / step) * step

  const ticks: number[] = []
  const epsilon = step * 1e-6
  for (let v = niceMin; v <= niceMax + epsilon; v += step) {
    const rounded = roundToPrecision(v, step)
    if (rounded >= min - epsilon && rounded <= max + epsilon) {
      ticks.push(Object.is(rounded, -0) ? 0 : rounded)
    }
  }
  return ticks.length > 0 ? ticks : [min, max]
}

export interface ChartBounds {
  maxTimeSec: number
  maxMult: number
  timeTicks: number[]
  multTicks: number[]
}

/**
 * Dynamically scales chart time and multiplier axes with comfortable headroom
 * so the curve never hugs the viewport edge.
 */
export function computeChartBounds(elapsedSec: number, currentMult: number): ChartBounds {
  const safeElapsed = Number.isFinite(elapsedSec) && elapsedSec > 0 ? elapsedSec : 0
  const safeMult = Number.isFinite(currentMult) && currentMult > 1 ? currentMult : 1

  const maxTimeSec = safeElapsed > 8.5 ? safeElapsed / 0.85 : 10
  const maxMult = safeMult > 1.8 ? 1 + (safeMult - 1) / 0.82 : 2.0

  const timeTicks = computeNiceTicks(0, maxTimeSec, 6)
  const multTicks = computeNiceTicks(1, maxMult, 6)
  return { maxTimeSec, maxMult, timeTicks, multTicks }
}

function niceNumber(value: number, round: boolean): number {
  const exponent = Math.floor(Math.log10(value))
  const fraction = value / 10 ** exponent
  let niceFraction: number

  if (round) {
    if (fraction < 1.5) niceFraction = 1
    else if (fraction < 3) niceFraction = 2
    else if (fraction < 7) niceFraction = 5
    else niceFraction = 10
  } else {
    if (fraction <= 1) niceFraction = 1
    else if (fraction <= 2) niceFraction = 2
    else if (fraction <= 5) niceFraction = 5
    else niceFraction = 10
  }
  return niceFraction * 10 ** exponent
}

function roundToPrecision(value: number, step: number): number {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1)
  return Number(value.toFixed(Math.min(6, decimals)))
}
