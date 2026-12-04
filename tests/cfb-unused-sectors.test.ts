import { expect, test } from "bun:test"
import JSZip from "jszip"
import { CircuitJsonToAltiumConverter } from "../lib"
import { board, type CircuitElement } from "./fixtures"
import {
  FREESECT,
  readCompoundFileAllocation,
  renderCompoundFileAllocation,
} from "./fixtures/compound-file-allocation"

const outline = [board({ width: 50, height: 30 })]
const cases: Array<{ name: string; elements: CircuitElement[] }> = [
  { name: "outline-only", elements: outline },
  {
    name: "board cutout",
    elements: [
      ...outline,
      {
        type: "pcb_cutout",
        pcb_cutout_id: "cutout",
        shape: "rect",
        center: { x: 0, y: 0 },
        width: 4,
        height: 4,
      },
    ],
  },
  {
    name: "scoped keepout",
    elements: [
      ...outline,
      { type: "source_component", source_component_id: "s1", name: "U1" },
      {
        type: "pcb_component",
        pcb_component_id: "p1",
        source_component_id: "s1",
        center: { x: 0, y: 0 },
        width: 2,
        height: 1,
        rotation: 0,
        layer: "top",
      },
      {
        type: "pcb_keepout",
        pcb_keepout_id: "keepout",
        shape: "rect",
        center: { x: 8, y: 0 },
        width: 3,
        height: 3,
        layers: ["top"],
        excluded_pcb_component_ids: ["p1"],
      },
    ],
  },
]

function convert(elements: CircuitElement[]) {
  const converter = new CircuitJsonToAltiumConverter(elements, {
    projectName: "outline-only",
  })
  converter.runUntilFinished()
  return converter.getOutput()
}

for (const { name, elements } of cases) {
  for (const table of ["FAT", "MiniFAT"] as const) {
    test(`${name} PcbDoc leaves unused ${table} entries FREESECT`, () => {
      const allocation = readCompoundFileAllocation(
        convert(elements).pcb.content,
      )
      const unused =
        table === "FAT"
          ? allocation.fat.slice(allocation.sectorCount)
          : allocation.miniFat.slice(allocation.miniSectorCount)
      expect(unused.length).toBeGreaterThan(0)
      expect([...new Set(unused)]).toEqual([FREESECT])
    })
  }
}

for (const table of ["FAT", "MiniFAT"] as const) {
  test(`outline-only SchDoc leaves unused ${table} entries FREESECT`, () => {
    const output = convert(outline)
    expect(output.schematics).toHaveLength(1)
    const allocation = readCompoundFileAllocation(output.schematics[0]!.content)
    const unused =
      table === "FAT"
        ? allocation.fat.slice(allocation.sectorCount)
        : allocation.miniFat.slice(allocation.miniSectorCount)
    expect(unused.length).toBeGreaterThan(0)
    expect([...new Set(unused)]).toEqual([FREESECT])
  })
}

test("snapshots actual FAT and MiniFAT allocation in both outline-only documents", async () => {
  const output = convert(outline)
  await expect(
    renderCompoundFileAllocation([output.pcb, ...output.schematics]),
  ).toMatchSvgSnapshot(import.meta.path)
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
