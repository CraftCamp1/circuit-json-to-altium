import { expect, test } from "bun:test"
import { board, extractArchive } from "./fixtures"

test("an explicit aperture suppresses automatic paste without changing its copper pad", async () => {
  const { pcb } = await extractArchive([
    board(),
    {
      type: "pcb_smtpad",
      pcb_smtpad_id: "pad",
      shape: "rect",
      layer: "top",
      x: 0,
      y: 0,
      width: 2,
      height: 1.4,
      corner_radius: 0.4,
    },
    {
      type: "pcb_solder_paste",
      pcb_solder_paste_id: "paste",
      pcb_smtpad_id: "pad",
      shape: "rect",
      layer: "top",
      x: 0,
      y: 0,
      width: 1.4,
      height: 0.98,
      corner_radius: 0.28,
    },
  ])
  const pad = pcb.pads[0]!
  expect(pcb.pads).toHaveLength(1)
  expect(pad.getDecoded("PASTEMASKEXPANSIONMODE")).toBe("Manual")
  expect(
    pad.getAltiumMeasurement("PASTEMASKEXPANSION_MANUAL")!.toMillimeters(),
  ).toBeLessThan(-1)
  expect(pad.getAltiumMeasurement("XSIZE")!.toMillimeters()).toBeCloseTo(2, 5)
  expect(pcb.regions.map((region) => region.layer)).toEqual(["TOPPASTE"])
})
