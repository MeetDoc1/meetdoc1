/**
 * Zero-dependency ISO/IEC 18004 QR Code Matrix generator (Byte mode, Level M, Versions 1–10)
 * plus MeetDoc Digital Emergency Medical Card payload & HTML5 Canvas PNG exporter.
 */

export interface QrMatrix {
  size: number
  version: number
  modules: boolean[][]
}

export interface EmergencyCardData {
  name: string
  nameBn: string
  age: number
  bloodGroup: string
  phone: string
  address: string
  emergencyName: string
  emergencyRel: string
  emergencyPhone: string
  patientCode?: string
}

interface VersionSpec {
  version: number
  totalCodewords: number
  ecPerBlock: number
  /** List of [blockCount, dataCodewordsPerBlock] */
  blocks: Array<[number, number]>
  alignmentCenters: number[]
}

// ISO/IEC 18004 Error Correction Level M specs for Versions 1–10
const VERSION_SPECS_M: VersionSpec[] = [
  { version: 1, totalCodewords: 26, ecPerBlock: 10, blocks: [[1, 16]], alignmentCenters: [] },
  { version: 2, totalCodewords: 44, ecPerBlock: 16, blocks: [[1, 28]], alignmentCenters: [6, 18] },
  { version: 3, totalCodewords: 70, ecPerBlock: 26, blocks: [[1, 44]], alignmentCenters: [6, 22] },
  { version: 4, totalCodewords: 100, ecPerBlock: 18, blocks: [[2, 32]], alignmentCenters: [6, 26] },
  { version: 5, totalCodewords: 134, ecPerBlock: 24, blocks: [[2, 43]], alignmentCenters: [6, 30] },
  { version: 6, totalCodewords: 172, ecPerBlock: 16, blocks: [[4, 27]], alignmentCenters: [6, 34] },
  { version: 7, totalCodewords: 196, ecPerBlock: 18, blocks: [[4, 31]], alignmentCenters: [6, 22, 38] },
  { version: 8, totalCodewords: 242, ecPerBlock: 22, blocks: [[2, 38], [2, 39]], alignmentCenters: [6, 24, 42] },
  { version: 9, totalCodewords: 292, ecPerBlock: 22, blocks: [[3, 36], [2, 37]], alignmentCenters: [6, 26, 46] },
  { version: 10, totalCodewords: 346, ecPerBlock: 26, blocks: [[4, 43], [1, 44]], alignmentCenters: [6, 28, 50] },
]

// GF(256) log / antilog tables with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255]
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a] + GF_LOG[b]]
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1])
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1)
    const root = GF_EXP[i]
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], root)
    }
    poly = next
  }
  return poly
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount)
  const buf = new Uint8Array(data.length + ecCount)
  buf.set(data, 0)
  for (let i = 0; i < data.length; i++) {
    const factor = buf[i]
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        buf[i + j] ^= gfMul(gen[j], factor)
      }
    }
  }
  return buf.slice(data.length)
}

function totalDataCodewords(spec: VersionSpec): number {
  return spec.blocks.reduce((sum, [count, size]) => sum + count * size, 0)
}

function byteCapacity(spec: VersionSpec): number {
  const countBits = spec.version <= 9 ? 8 : 16
  return Math.floor((totalDataCodewords(spec) * 8 - 4 - countBits) / 8)
}

function selectVersionAndBytes(text: string): { spec: VersionSpec; bytes: Uint8Array } {
  const encoder = new TextEncoder()
  const raw = encoder.encode(text)
  for (const spec of VERSION_SPECS_M) {
    if (raw.length <= byteCapacity(spec)) {
      return { spec, bytes: raw }
    }
  }
  const maxSpec = VERSION_SPECS_M[VERSION_SPECS_M.length - 1]
  return { spec: maxSpec, bytes: raw.slice(0, byteCapacity(maxSpec)) }
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const capacity = totalDataCodewords(spec)
  const bits: number[] = []
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1)
    }
  }

  // Byte mode indicator (0100) + character count
  pushBits(0b0100, 4)
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16)
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8)
  }

  const maxBits = capacity * 8
  const terminatorLen = Math.min(4, maxBits - bits.length)
  pushBits(0, terminatorLen)

  while (bits.length % 8 !== 0) {
    bits.push(0)
  }

  const codewords = new Uint8Array(capacity)
  const filledBytes = bits.length / 8
  for (let i = 0; i < filledBytes; i++) {
    let b = 0
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bits[i * 8 + j]
    }
    codewords[i] = b
  }

  // Pad alternating 0xEC, 0x11
  for (let i = filledBytes; i < capacity; i++) {
    codewords[i] = (i - filledBytes) % 2 === 0 ? 0xec : 0x11
  }
  return codewords
}

function interleaveCodewords(data: Uint8Array, spec: VersionSpec): Uint8Array {
  const dataBlocks: Uint8Array[] = []
  const ecBlocks: Uint8Array[] = []
  let offset = 0

  for (const [count, size] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const block = data.slice(offset, offset + size)
      offset += size
      dataBlocks.push(block)
      ecBlocks.push(rsComputeEc(block, spec.ecPerBlock))
    }
  }

  const result: number[] = []
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length))
  for (let col = 0; col < maxDataLen; col++) {
    for (const block of dataBlocks) {
      if (col < block.length) result.push(block[col])
    }
  }
  for (let col = 0; col < spec.ecPerBlock; col++) {
    for (const block of ecBlocks) {
      result.push(block[col])
    }
  }
  return new Uint8Array(result)
}

function createMatrix(size: number): boolean[][] {
  return Array.from({ length: size }, () => Array<boolean>(size).fill(false))
}

function placeFinder(modules: boolean[][], reserved: boolean[][], row: number, col: number): void {
  const size = modules.length
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = row + dr
      const c = col + dc
      if (r < 0 || r >= size || c < 0 || c >= size) continue
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6
      const isBorder = inOuter && (dr === 0 || dr === 6 || dc === 0 || dc === 6)
      const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4
      modules[r][c] = isBorder || isCenter
      reserved[r][c] = true
    }
  }
}

function placeAlignment(modules: boolean[][], reserved: boolean[][], r0: number, c0: number): void {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc))
      modules[r0 + dr][c0 + dc] = dist !== 1
      reserved[r0 + dr][c0 + dc] = true
    }
  }
}

function computeFormatBits(mask: number): number {
  // Error correction Level M indicator = 0b00
  const data = (0b00 << 3) | mask
  let rem = data << 10
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x537 << (i - 10)
    }
  }
  return ((data << 10) | rem) ^ 0x5412
}

function computeVersionBits(version: number): number {
  let rem = version << 12
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) {
      rem ^= 0x1f25 << (i - 12)
    }
  }
  return (version << 12) | rem
}

function drawFormatInfo(modules: boolean[][], reserved: boolean[][], mask: number): void {
  const size = modules.length
  const bits = computeFormatBits(mask)
  const bitAt = (i: number) => ((bits >>> i) & 1) === 1

  // Copy 1: around top-left finder
  for (let i = 0; i <= 5; i++) {
    modules[8][i] = bitAt(i)
    reserved[8][i] = true
  }
  modules[8][7] = bitAt(6)
  reserved[8][7] = true
  modules[8][8] = bitAt(7)
  reserved[8][8] = true
  modules[7][8] = bitAt(8)
  reserved[7][8] = true
  for (let i = 9; i < 15; i++) {
    modules[14 - i][8] = bitAt(i)
    reserved[14 - i][8] = true
  }

  // Copy 2: bottom-left & top-right
  for (let i = 0; i < 7; i++) {
    modules[size - 1 - i][8] = bitAt(i)
    reserved[size - 1 - i][8] = true
  }
  for (let i = 7; i < 15; i++) {
    modules[8][size - 15 + i] = bitAt(i)
    reserved[8][size - 15 + i] = true
  }
}

function drawVersionInfo(modules: boolean[][], reserved: boolean[][], version: number): void {
  if (version < 7) return
  const size = modules.length
  const bits = computeVersionBits(version)
  for (let i = 0; i < 18; i++) {
    const bit = ((bits >>> i) & 1) === 1
    const a = size - 11 + (i % 3)
    const b = Math.floor(i / 3)
    modules[a][b] = bit
    reserved[a][b] = true
    modules[b][a] = bit
    reserved[b][a] = true
  }
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0
    case 1:
      return r % 2 === 0
    case 2:
      return c % 3 === 0
    case 3:
      return (r + c) % 3 === 0
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
  }
}

function computePenalty(modules: boolean[][]): number {
  const size = modules.length
  let penalty = 0

  // Rule 1: runs of 5+ same-color modules
  for (let r = 0; r < size; r++) {
    let run = 1
    for (let c = 1; c < size; c++) {
      if (modules[r][c] === modules[r][c - 1]) {
        run++
      } else {
        if (run >= 5) penalty += 3 + (run - 5)
        run = 1
      }
    }
    if (run >= 5) penalty += 3 + (run - 5)
  }
  for (let c = 0; c < size; c++) {
    let run = 1
    for (let r = 1; r < size; r++) {
      if (modules[r][c] === modules[r - 1][c]) {
        run++
      } else {
        if (run >= 5) penalty += 3 + (run - 5)
        run = 1
      }
    }
    if (run >= 5) penalty += 3 + (run - 5)
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r][c]
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        penalty += 3
      }
    }
  }

  // Rule 4: dark/light balance
  let dark = 0
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) dark++
    }
  }
  const pct = (dark * 100) / (size * size)
  penalty += Math.floor(Math.abs(pct - 50) / 5) * 10

  return penalty
}

export function generateQrMatrix(text: string): QrMatrix {
  const { spec, bytes } = selectVersionAndBytes(text)
  const size = 17 + 4 * spec.version
  const modules = createMatrix(size)
  const reserved = createMatrix(size)

  // Finder patterns + separators
  placeFinder(modules, reserved, 0, 0)
  placeFinder(modules, reserved, 0, size - 7)
  placeFinder(modules, reserved, size - 7, 0)

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const bit = i % 2 === 0
    if (!reserved[6][i]) {
      modules[6][i] = bit
      reserved[6][i] = true
    }
    if (!reserved[i][6]) {
      modules[i][6] = bit
      reserved[i][6] = true
    }
  }

  // Alignment patterns (skip corners overlapping finder patterns)
  for (const r0 of spec.alignmentCenters) {
    for (const c0 of spec.alignmentCenters) {
      if (reserved[r0][c0]) continue
      placeAlignment(modules, reserved, r0, c0)
    }
  }

  // Dark module
  modules[4 * spec.version + 9][8] = true
  reserved[4 * spec.version + 9][8] = true

  // Reserve format & version areas before placing data bits
  drawFormatInfo(modules, reserved, 0)
  drawVersionInfo(modules, reserved, spec.version)

  const data = encodeDataCodewords(bytes, spec)
  const finalBytes = interleaveCodewords(data, spec)

  // Zigzag placement
  let bitIdx = 0
  const totalBits = finalBytes.length * 8
  let upward = true
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert
      for (let j = 0; j < 2; j++) {
        const c = right - j
        if (reserved[r][c]) continue
        let dark = false
        if (bitIdx < totalBits) {
          dark = ((finalBytes[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1
          bitIdx++
        }
        modules[r][c] = dark
      }
    }
    upward = !upward
  }

  // Evaluate masks 0–7 and pick lowest penalty
  let bestMask = 0
  let bestPenalty = Number.POSITIVE_INFINITY
  for (let mask = 0; mask < 8; mask++) {
    const candidate = modules.map((row) => row.slice())
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!reserved[r][c] && maskBit(mask, r, c)) {
          candidate[r][c] = !candidate[r][c]
        }
      }
    }
    drawFormatInfo(candidate, createMatrix(size), mask)
    const p = computePenalty(candidate)
    if (p < bestPenalty) {
      bestPenalty = p
      bestMask = mask
    }
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r][c] && maskBit(bestMask, r, c)) {
        modules[r][c] = !modules[r][c]
      }
    }
  }
  drawFormatInfo(modules, reserved, bestMask)

  return { size, version: spec.version, modules }
}

export function buildEmergencyQrText(data: EmergencyCardData): string {
  const safeName = data.name.trim() || data.nameBn.trim() || 'N/A'
  const safeBlood = data.bloodGroup.trim() || 'N/A'
  const safeIceName = data.emergencyName.trim() || 'N/A'
  const safeIcePhone = data.emergencyPhone.trim() || 'N/A'

  return [
    'MEETDOC EMERGENCY',
    `Name: ${safeName}`,
    `Blood: ${safeBlood}`,
    `ICE: ${safeIceName} (${safeIcePhone})`,
  ].join('\n')
}

export function formatEmergencySummaryText(
  data: Pick<
    EmergencyCardData,
    'name' | 'nameBn' | 'bloodGroup' | 'address' | 'emergencyName' | 'emergencyRel' | 'emergencyPhone'
  >,
  language: 'en' | 'bn' = 'en'
): string {
  const enName = data.name.trim()
  const bnName = data.nameBn.trim()
  const blood = data.bloodGroup.trim()
  const addr = data.address.trim()
  const iceName = data.emergencyName.trim()
  const iceRel = data.emergencyRel.trim()
  const icePhone = data.emergencyPhone.trim()

  if (language === 'bn') {
    const displayName =
      bnName && enName && bnName !== enName
        ? `${bnName} (${enName})`
        : bnName || enName || 'দেওয়া হয়নি'
    const contactBase = iceName || 'দেওয়া হয়নি'
    const contactWithRel = iceRel ? `${contactBase} (${iceRel})` : contactBase
    const contactLine = `${contactWithRel} — ${icePhone || 'দেওয়া হয়নি'}`
    return [
      'মিটডক জরুরি তথ্য',
      `নাম: ${displayName}`,
      `রক্তের গ্রুপ: ${blood || 'দেওয়া হয়নি'}`,
      `ঠিকানা: ${addr || 'দেওয়া হয়নি'}`,
      `জরুরি যোগাযোগ: ${contactLine}`,
    ].join('\n')
  }

  const displayName = enName || bnName || 'Not provided'
  const contactBase = iceName || 'Not provided'
  const contactWithRel = iceRel ? `${contactBase} (${iceRel})` : contactBase
  const contactLine = `${contactWithRel} — ${icePhone || 'Not provided'}`
  return [
    'MeetDoc Emergency Summary',
    `Name: ${displayName}`,
    `Blood Group: ${blood || 'Not provided'}`,
    `Address: ${addr || 'Not provided'}`,
    `Emergency Contact: ${contactLine}`,
  ].join('\n')
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

export function renderEmergencyCardToPngDataUrl(
  data: EmergencyCardData,
  qr: QrMatrix
): string | null {
  try {
    const width = 1040
    const height = 620
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    // Outer white card background
    ctx.fillStyle = '#ffffff'
    drawRoundedRect(ctx, 0, 0, width, height, 28)
    ctx.fill()

    // MeetDoc green header banner
    ctx.save()
    drawRoundedRect(ctx, 0, 0, width, 128, 28)
    ctx.clip()
    const grad = ctx.createLinearGradient(0, 0, width, 128)
    grad.addColorStop(0, '#1f6f54')
    grad.addColorStop(1, '#14533e')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, 128)
    ctx.restore()

    // Flatten bottom corners of header
    ctx.fillStyle = '#14533e'
    ctx.fillRect(width - 28, 100, 28, 28)
    ctx.fillStyle = '#1f6f54'
    ctx.fillRect(0, 100, 28, 28)

    // Header text
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif'
    ctx.fillText('MeetDoc', 44, 62)

    ctx.fillStyle = 'rgba(255,255,255,0.88)'
    ctx.font = '600 17px system-ui, -apple-system, sans-serif'
    ctx.fillText(
      data.patientCode
        ? `DIGITAL EMERGENCY MEDICAL ID  •  ${data.patientCode}`
        : 'DIGITAL EMERGENCY MEDICAL ID',
      44,
      96
    )

    // Blood group pill on top-right
    const bloodLabel = data.bloodGroup.trim() || 'N/A'
    ctx.fillStyle = '#ffffff'
    drawRoundedRect(ctx, width - 200, 28, 156, 72, 16)
    ctx.fill()
    ctx.fillStyle = '#64748b'
    ctx.font = '700 13px system-ui, -apple-system, sans-serif'
    ctx.fillText('BLOOD GROUP', width - 178, 52)
    ctx.fillStyle = '#b91c1c'
    ctx.font = '800 32px system-ui, -apple-system, sans-serif'
    ctx.fillText(bloodLabel, width - 178, 86)

    // Left column: Patient details
    ctx.fillStyle = '#0f172a'
    ctx.font = '800 34px system-ui, -apple-system, sans-serif'
    ctx.fillText(data.name.trim() || 'Patient', 44, 192)

    if (data.nameBn.trim()) {
      ctx.fillStyle = '#1f6f54'
      ctx.font = '600 22px system-ui, -apple-system, sans-serif'
      ctx.fillText(data.nameBn.trim(), 44, 228)
    }

    const drawField = (label: string, value: string, x: number, y: number, maxW: number) => {
      ctx.fillStyle = '#64748b'
      ctx.font = '700 14px system-ui, -apple-system, sans-serif'
      ctx.fillText(label.toUpperCase(), x, y)
      ctx.fillStyle = '#0f172a'
      ctx.font = '600 21px system-ui, -apple-system, sans-serif'
      ctx.fillText(value || 'Not provided', x, y + 30, maxW)
    }

    const ageLabel = data.age > 0 ? `${data.age} years` : 'Not provided'
    drawField('Age', ageLabel, 44, 282, 200)
    drawField('Phone Number', data.phone.trim(), 270, 282, 340)
    drawField('Residential Address', data.address.trim(), 44, 358, 570)

    // Emergency Contact box
    ctx.fillStyle = '#ecfdf5'
    ctx.strokeStyle = '#86efac'
    ctx.lineWidth = 2
    drawRoundedRect(ctx, 44, 424, 590, 148, 16)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = '#166534'
    ctx.font = '700 15px system-ui, -apple-system, sans-serif'
    ctx.fillText('EMERGENCY CONTACT (ICE)', 68, 458)

    ctx.fillStyle = '#0f172a'
    ctx.font = '800 24px system-ui, -apple-system, sans-serif'
    const relSuffix = data.emergencyRel.trim() ? ` (${data.emergencyRel.trim()})` : ''
    ctx.fillText((data.emergencyName.trim() || 'Not provided') + relSuffix, 68, 498, 540)

    ctx.fillStyle = '#1f6f54'
    ctx.font = '700 23px system-ui, -apple-system, sans-serif'
    ctx.fillText(data.emergencyPhone.trim() || 'Not provided', 68, 538, 540)

    // Right column: QR code box with 4-module quiet zone
    const qrBoxSize = 296
    const qrBoxX = width - qrBoxSize - 48
    const qrBoxY = 178
    ctx.fillStyle = '#f8fafc'
    ctx.strokeStyle = '#cbd5e1'
    ctx.lineWidth = 2
    drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize + 68, 18)
    ctx.fill()
    ctx.stroke()

    const quiet = 4
    const totalMods = qr.size + quiet * 2
    const modPx = Math.floor((qrBoxSize - 28) / totalMods)
    const drawnSize = totalMods * modPx
    const startX = qrBoxX + Math.floor((qrBoxSize - drawnSize) / 2)
    const startY = qrBoxY + 14

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(startX, startY, drawnSize, drawnSize)
    ctx.fillStyle = '#0f172a'
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          ctx.fillRect(startX + (c + quiet) * modPx, startY + (r + quiet) * modPx, modPx, modPx)
        }
      }
    }

    ctx.fillStyle = '#475569'
    ctx.font = '600 15px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Scan for emergency summary', qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 18)
    ctx.fillStyle = '#1f6f54'
    ctx.font = '700 13px system-ui, -apple-system, sans-serif'
    ctx.fillText('MeetDoc Telemedicine', qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 44)
    ctx.textAlign = 'left'

    // Subtle card border
    ctx.strokeStyle = '#bbf7d0'
    ctx.lineWidth = 3
    drawRoundedRect(ctx, 1.5, 1.5, width - 3, height - 3, 28)
    ctx.stroke()

    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}
