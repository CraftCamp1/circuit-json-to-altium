import { beforeAll, expect, test } from "bun:test"
import "bun-match-svg"
import {
  type AltiumPcbDocument,
  getPcbRegionGeometry,
  serializeAltiumPcbLayerToSvg,
} from "altiumts"
import { board, extractArchive } from "./fixtures"

let pcb: AltiumPcbDocument

beforeAll(async () => {
  const result = await extractArchive([
    board(),
    {
      type: "pcb_solder_paste",
      pcb_solder_paste_id: "rounded_top",
      shape: "rect",
      layer: "top",
      x: -3,
      y: 0,
      width: 2,
      height: 1.5,
      corner_radius: 0.375,
    },
    {
      type: "pcb_solder_paste",
      pcb_solder_paste_id: "rounded_bottom",
      shape: "rotated_rect",
      layer: "bottom",
      x: 0,
      y: 0,
      width: 2,
      height: 1.5,
      corner_radius: 0.25,
      ccw_rotation: 30,
    },
    {
      type: "pcb_solder_paste",
      pcb_solder_paste_id: "zero_top",
      shape: "rect",
      layer: "top",
      x: 3,
      y: 0,
      width: 2,
      height: 1.5,
      corner_radius: 0,
    },
  ])
  pcb = result.pcb
  const options = {
    width: 800,
    height: 400,
    viewBox: { x: 1000, y: 1000, width: 800, height: 400 },
    showText: false,
  }
  const top = serializeAltiumPcbLayerToSvg(pcb, "TOPPASTE", options)
  const bottom = serializeAltiumPcbLayerToSvg(pcb, "BOTTOMPASTE", options)
  const comparison = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="440"><rect width="100%" height="100%" fill="#111"/><text x="30" y="30" fill="white" font-size="24">Native Altium top paste: rounded and zero</text><text x="830" y="30" fill="white" font-size="24">Native Altium bottom paste: rotated</text>${top.replace("<svg", '<svg x="0" y="40"')}${bottom.replace("<svg", '<svg x="800" y="40"')}</svg>`
  await expect(comparison).toMatchSvgSnapshot(import.meta.path)
})

test.failing("explicit rounded paste survives native Altium binary export on both sides", () => {
  const regions = pcb.getRecordsByKind("Region")
  expect(regions.map((region) => region.getDecoded("LAYER"))).toEqual([
    "TOPPASTE",
    "BOTTOMPASTE",
    "TOPPASTE",
  ])
  expect(
    getPcbRegionGeometry(regions[0]!).outline.points.length,
  ).toBeGreaterThan(8)
  expect(
    getPcbRegionGeometry(regions[1]!).outline.points.length,
  ).toBeGreaterThan(8)
  expect(getPcbRegionGeometry(regions[2]!).outline.points).toHaveLength(5)
  expect(pcb.getRecordsByKind("Pad")).toHaveLength(0)
})
