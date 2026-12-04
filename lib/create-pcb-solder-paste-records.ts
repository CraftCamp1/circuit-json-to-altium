import { pcb_solder_paste } from "circuit-json"
import {
  createAltiumRegionRecord,
  createCirclePoints,
  createRoundedRectPoints,
} from "./create-pcb-annotation-primitives"
import { byType } from "./format"
import type {
  CircuitElement,
  PcbComponentId,
  Point,
  PointTransform,
} from "./types"

/** Paste contours are right-handed board-world mm (+X right, +Y up, +Z above).
 * Vertices are points. The paired board transform converts them to native mils.
 * Paste-only regions avoid introducing extra copper or electrical pads.
 */
export function createPcbSolderPasteRecords({
  circuitJson,
  circuitToAltiumPcbPoint,
  componentIndex,
}: {
  circuitJson: CircuitElement[]
  circuitToAltiumPcbPoint: PointTransform
  componentIndex: ReadonlyMap<PcbComponentId, number>
}): string[] {
  return byType(circuitJson, "pcb_solder_paste").map((element) => {
    // Older Circuit JSON emitters omitted the radius on capsule apertures.
    const legacyPill =
      (element.shape === "pill" || element.shape === "rotated_pill") &&
      element.radius === undefined
        ? {
            ...element,
            radius: Math.min(Number(element.width), Number(element.height)) / 2,
          }
        : element
    const paste = pcb_solder_paste.parse(legacyPill)
    let points: Point[]
    let holes: Point[][] = []
    if (paste.shape === "polygon") {
      points = paste.points
      holes = paste.holes ?? []
    } else if (paste.shape === "circle") {
      points = createCirclePoints({ center: paste, radiusMm: paste.radius })
    } else if (paste.shape === "oval") {
      points = createCirclePoints({ center: { x: 0, y: 0 }, radiusMm: 1 }).map(
        (point) => ({
          x: paste.x + (point.x * paste.width) / 2,
          y: paste.y + (point.y * paste.height) / 2,
        }),
      )
    } else {
      const cornerRadiusMm =
        paste.shape === "pill" || paste.shape === "rotated_pill"
          ? paste.radius
          : (paste.corner_radius ?? 0)
      points = createRoundedRectPoints({
        center: paste,
        widthMm: paste.width,
        heightMm: paste.height,
        cornerRadiusMm,
        rotationDegrees: "ccw_rotation" in paste ? paste.ccw_rotation : 0,
      })
    }
    return createAltiumRegionRecord({
      circuitPoints: points,
      innerRings: holes,
      circuitToAltiumPcbPoint,
      layer: paste.layer === "bottom" ? "BOTTOMPASTE" : "TOPPASTE",
      altiumComponentIndex: componentIndex.get(paste.pcb_component_id ?? ""),
    })
  })
}
