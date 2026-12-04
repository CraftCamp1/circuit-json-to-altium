import { expect, test } from "bun:test"
import {
  AltiumSchArcRecord,
  type AltiumSchDoc,
  AltiumSchEllipseRecord,
  AltiumSchEllipticalArcRecord,
} from "altiumts"
import {
  board,
  type CircuitElement,
  expectValidSchematic,
  extractArchive,
} from "./fixtures"

test("writes standalone schematic_circle and schematic_arc sheet annotations as native Altium records", async () => {
  const circuitJson: CircuitElement[] = [
    board(),
    {
      type: "schematic_circle",
      schematic_circle_id: "sheet_circle_filled",
      center: { x: 2, y: 3 },
      radius: 1.5,
      stroke_width: 0.1,
      color: "#112233",
      fill_color: "#ddeeff",
      is_filled: true,
      is_dashed: false,
    },
    {
      type: "schematic_circle",
      schematic_circle_id: "sheet_circle_dashed",
      center: { x: -4, y: 1 },
      radius: 2,
      stroke_width: 0.05,
      color: "#aa0000",
      is_filled: false,
      is_dashed: true,
    },
    {
      type: "schematic_arc",
      schematic_arc_id: "sheet_arc_ccw",
      center: { x: 8, y: 2 },
      radius: 2.5,
      start_angle_degrees: 30,
      end_angle_degrees: 150,
      direction: "counterclockwise",
      stroke_width: 0.1,
      color: "#334455",
      is_dashed: false,
    },
    {
      type: "schematic_arc",
      schematic_arc_id: "sheet_arc_cw",
      center: { x: 12, y: -2 },
      radius: 1,
      start_angle_degrees: 10,
      end_angle_degrees: 90,
      direction: "clockwise",
      stroke_width: 0.05,
      color: "#008000",
      is_dashed: true,
    },
    {
      type: "schematic_arc",
      schematic_arc_id: "sheet_elliptical_arc",
      center: { x: 16, y: 4 },
      radius: 3,
      altium_secondary_radius: 1.25,
      start_angle_degrees: 200,
      end_angle_degrees: 340,
      direction: "counterclockwise",
      stroke_width: 0.1,
      color: "#556677",
      is_dashed: false,
    },
  ]

  const { schematics } = await extractArchive(circuitJson)
  const schematic = schematics[0] as AltiumSchDoc

  const circles = schematic
    .getRecordsByKind("8")
    .filter((record): record is AltiumSchEllipseRecord => {
      return (
        record instanceof AltiumSchEllipseRecord &&
        schematic.getParent(record) === undefined
      )
    })
  const arcs = schematic
    .getRecordsByKind("12")
    .filter((record): record is AltiumSchArcRecord => {
      return (
        record instanceof AltiumSchArcRecord &&
        schematic.getParent(record) === undefined
      )
    })
  const ellipticalArcs = schematic
    .getRecordsByKind("11")
    .filter((record): record is AltiumSchEllipticalArcRecord => {
      return (
        record instanceof AltiumSchEllipticalArcRecord &&
        schematic.getParent(record) === undefined
      )
    })

  expect(circles).toHaveLength(2)
  expect(circles[0]?.getNumber("RADIUS")).toBe(30)
  expect(circles[0]?.getNumber("SECONDARYRADIUS")).toBe(30)
  expect(circles[0]?.getNumber("COLOR")).toBe(0x33_22_11)
  expect(circles[0]?.getNumber("AREACOLOR")).toBe(0xff_ee_dd)
  expect(circles[0]?.getBoolean("ISSOLID")).toBe(true)
  expect(circles[0]?.getNumber("LINEWIDTH")).toBe(2)
  expect(circles[0]?.getNumber("LINESTYLE")).toBe(0)

  expect(circles[1]?.getNumber("RADIUS")).toBe(40)
  expect(circles[1]?.getNumber("SECONDARYRADIUS")).toBe(40)
  expect(circles[1]?.getNumber("COLOR")).toBe(0x00_00_aa)
  expect(circles[1]?.getBoolean("ISSOLID")).toBe(false)
  expect(circles[1]?.getNumber("LINEWIDTH")).toBe(1)
  expect(circles[1]?.getNumber("LINESTYLE")).toBe(1)

  expect(arcs).toHaveLength(2)
  expect(arcs[0]?.getNumber("RADIUS")).toBe(50)
  expect(arcs[0]?.getNumber("STARTANGLE")).toBe(30)
  expect(arcs[0]?.getNumber("ENDANGLE")).toBe(150)
  expect(arcs[0]?.getNumber("COLOR")).toBe(0x55_44_33)
  expect(arcs[0]?.getNumber("LINEWIDTH")).toBe(2)
  expect(arcs[0]?.getNumber("LINESTYLE")).toBe(0)

  // Clockwise circuit-json arc swaps STARTANGLE/ENDANGLE for Altium's CCW arcs.
  expect(arcs[1]?.getNumber("RADIUS")).toBe(20)
  expect(arcs[1]?.getNumber("STARTANGLE")).toBe(90)
  expect(arcs[1]?.getNumber("ENDANGLE")).toBe(10)
  expect(arcs[1]?.getNumber("COLOR")).toBe(0x00_80_00)
  expect(arcs[1]?.getNumber("LINESTYLE")).toBe(1)

  expect(ellipticalArcs).toHaveLength(1)
  expect(ellipticalArcs[0]?.getNumber("RADIUS")).toBe(60)
  expect(ellipticalArcs[0]?.getNumber("SECONDARYRADIUS")).toBe(25)
  expect(ellipticalArcs[0]?.getNumber("STARTANGLE")).toBe(200)
  expect(ellipticalArcs[0]?.getNumber("ENDANGLE")).toBe(340)
  expect(ellipticalArcs[0]?.getNumber("COLOR")).toBe(0x77_66_55)

  // Sheet bounds must include the circle/arc radii so circles stay inside the sheet.
  const sheet = schematic.getRecordsByKind("31")[0]
  const sheetWidth = sheet?.getNumber("CUSTOMX") ?? 0
  const sheetHeight = sheet?.getNumber("CUSTOMY") ?? 0
  for (const circle of circles) {
    const cx = circle.getNumber("LOCATION.X") ?? 0
    const cy = circle.getNumber("LOCATION.Y") ?? 0
    const r = circle.getNumber("RADIUS") ?? 0
    expect(cx - r).toBeGreaterThanOrEqual(0)
    expect(cy - r).toBeGreaterThanOrEqual(0)
    expect(cx + r).toBeLessThanOrEqual(sheetWidth)
    expect(cy + r).toBeLessThanOrEqual(sheetHeight)
  }

  expectValidSchematic(schematic)
})
