import { expect, test } from "bun:test"
import { AltiumPadRecord, getAltiumPcbPadGeometry } from "altiumts"
import {
  board,
  type CircuitElement,
  expectValidPcb,
  extractArchive,
} from "./fixtures"

test("exports square and equal-sided rect non-plated holes with Altium SQUARE hole shape", async () => {
  const elements: CircuitElement[] = [
    board(),
    {
      type: "pcb_hole",
      pcb_hole_id: "hole-square",
      hole_shape: "square",
      hole_diameter: 1.5,
      x: -2,
      y: 0,
    },
    {
      type: "pcb_hole",
      pcb_hole_id: "hole-rect-square",
      hole_shape: "rect",
      hole_width: 2,
      hole_height: 2,
      ccw_rotation: 45,
      x: 2,
      y: 0,
    },
    {
      type: "pcb_hole",
      pcb_hole_id: "hole-circle",
      hole_shape: "circle",
      hole_diameter: 1.2,
      x: 0,
      y: 2,
    },
  ]

  const { pcb } = await extractArchive(elements)
  const [squarePad, rectSquarePad, circlePad] = pcb.pads

  expect(squarePad?.get("PLATED")).toBe("FALSE")
  expect(squarePad?.get("HOLESHAPE")).toBe("SQUARE")
  expect(squarePad?.get("SHAPE")).toBe("RECTANGLE")
  expect(
    squarePad?.getAltiumMeasurement("HOLESIZE")?.toMillimeters(),
  ).toBeCloseTo(1.5, 4)

  expect(rectSquarePad?.get("PLATED")).toBe("FALSE")
  expect(rectSquarePad?.get("HOLESHAPE")).toBe("SQUARE")
  expect(rectSquarePad?.get("SHAPE")).toBe("RECTANGLE")
  expect(rectSquarePad?.getNumber("ROTATION")).toBe(45)
  expect(rectSquarePad?.getNumber("HOLEROTATION")).toBe(0)
  expect(
    rectSquarePad?.getAltiumMeasurement("HOLESIZE")?.toMillimeters(),
  ).toBeCloseTo(2, 4)

  expect(circlePad?.get("PLATED")).toBe("FALSE")
  expect(circlePad).toBeInstanceOf(AltiumPadRecord)
  expect(
    getAltiumPcbPadGeometry({ record: circlePad as AltiumPadRecord }).holeShape,
  ).toBe("ROUND")
  expect(circlePad?.get("SHAPE")).toBe("ROUND")

  expectValidPcb(pcb)
})
