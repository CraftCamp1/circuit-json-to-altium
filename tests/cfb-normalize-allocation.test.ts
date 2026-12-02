import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import CFB from "cfb"
import JSZip from "jszip"
import { CircuitJsonToAltiumConverter } from "../lib"
import { normalizeCompoundFileAllocation } from "../lib/normalize-compound-file-allocation"
import { board } from "./fixtures"
import {
  FREESECT,
  readCompoundFileAllocation,
} from "./fixtures/compound-file-allocation"

const hash = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex")

test("preserves every stream and live chain across extended DIFAT and MiniFAT tables", () => {
  const compound = CFB.utils.cfb_new()
  CFB.utils.cfb_add(
    compound,
    "large",
    new Uint8Array(8 * 1024 * 1024).fill(0x5a),
  )
  for (let index = 0; index < 150; index++) {
    CFB.utils.cfb_add(
      compound,
      `small-${index}`,
      new Uint8Array(65).fill(index),
    )
  }
  const original = new Uint8Array(CFB.write(compound, { type: "buffer" }))
  const originalHash = hash(original)
  const view = new DataView(original.buffer)
  expect(view.getUint32(0x2c, true)).toBeGreaterThan(109)
  expect(view.getUint32(0x48, true)).toBeGreaterThan(0)
  expect(view.getUint32(0x40, true)).toBeGreaterThan(1)
  const before = readCompoundFileAllocation(original)
  expect(before.fat.at(-1)).toBe(0xfffffffe)
  expect(before.miniFat.at(-1)).toBe(0xfffffffe)

  const normalized = normalizeCompoundFileAllocation(original)
  const after = readCompoundFileAllocation(normalized)
  expect(after.fat.slice(0, after.sectorCount)).toEqual(
    before.fat.slice(0, before.sectorCount),
  )
  expect(after.miniFat.slice(0, after.miniSectorCount)).toEqual(
    before.miniFat.slice(0, before.miniSectorCount),
  )
  expect([...new Set(after.fat.slice(after.sectorCount))]).toEqual([FREESECT])
  expect([...new Set(after.miniFat.slice(after.miniSectorCount))]).toEqual([
    FREESECT,
  ])
  expect(hash(original)).toBe(originalHash)
  expect(hash(normalized)).not.toBe(originalHash)
  expect(hash(normalizeCompoundFileAllocation(normalized))).toBe(
    hash(normalized),
  )

  const streams = (bytes: Uint8Array) => {
    const parsed = CFB.read(bytes, { type: "buffer" })
    return parsed.FileIndex.flatMap((entry, index) =>
      entry.type === 2
        ? [
            {
              path: parsed.FullPaths[index],
              size: entry.size,
              hash: hash(Uint8Array.from(entry.content)),
            },
          ]
        : [],
    )
  }
  expect(streams(normalized)).toEqual(streams(original))
})

test("writes FREESECT padding into the PcbDoc and SchDoc files inside an export ZIP", async () => {
  const converter = new CircuitJsonToAltiumConverter([
    board({ width: 50, height: 30 }),
  ])
  converter.runUntilFinished()
  const zip = await JSZip.loadAsync(await converter.getOutputZip())
  const documents = Object.values(zip.files).filter((file) =>
    /\.(PcbDoc|SchDoc)$/u.test(file.name),
  )
  expect(documents).toHaveLength(2)
  for (const document of documents) {
    const allocation = readCompoundFileAllocation(
      await document.async("uint8array"),
    )
    expect([...new Set(allocation.fat.slice(allocation.sectorCount))]).toEqual([
      FREESECT,
    ])
    expect([
      ...new Set(allocation.miniFat.slice(allocation.miniSectorCount)),
    ]).toEqual([FREESECT])
  }
})
