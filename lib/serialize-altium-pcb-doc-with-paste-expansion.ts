import { parseAltiumPcbDoc, serializeAltiumPcbDocToBinary } from "altiumts"
import CFB from "cfb"

const PASTE_FIELDS = /\|PASTEMASKEXPANSION(?:MODE|_MANUAL)=[^|\r\n]*/giu
const PAD_STREAM = "/Pads6/Data"

/** Preserve manual paste expansion through the pinned native writer.
 * Altiumts' parsePadStream/decodePad define six framed subrecords per pad:
 * the fifth contains a signed LE expansion at byte 86 (10,000 units/mil)
 * and its mode at byte 101. Its current writer leaves these bytes zeroed.
 */
export function serializeAltiumPcbDocWithPasteExpansion(
  source: string,
): Uint8Array {
  if (!/\|PASTEMASKEXPANSION(?:MODE|_MANUAL)=/iu.test(source)) {
    return serializeAltiumPcbDocToBinary(source)
  }
  const pads = parseAltiumPcbDoc(source).getRecordsByKind("Pad")
  const expansions = new Map<number, { units: number; mode: number }>()
  for (const [index, pad] of pads.entries()) {
    const modeText = pad.getDecoded("PASTEMASKEXPANSIONMODE")
    const measurement = pad.getAltiumMeasurement("PASTEMASKEXPANSION_MANUAL")
    if (modeText === undefined && measurement === undefined) continue
    const modes: Record<string, number> = {
      NONE: 0,
      RULE: 1,
      MANUAL: 2,
      "0": 0,
      "1": 1,
      "2": 2,
    }
    const mode = modes[(modeText ?? "None").toUpperCase()]
    const units = Math.round((measurement?.toMils() ?? 0) * 10000)
    if (
      mode === undefined ||
      !Number.isFinite(units) ||
      units < -2147483648 ||
      units > 2147483647
    ) {
      throw new Error("Unsupported Altium pad paste expansion")
    }
    expansions.set(index, { units, mode })
  }
  const stripped = source
    .split(/\r?\n/u)
    .map((line) =>
      /^\|RECORD=Pad(?:\||$)/iu.test(line)
        ? line.replace(PASTE_FIELDS, "")
        : line,
    )
    .join("\r\n")
  const serialized = serializeAltiumPcbDocToBinary(stripped)
  if (expansions.size === 0) return serialized
  const compound = CFB.read(serialized, { type: "buffer" })
  const stream = CFB.find(compound, PAD_STREAM)
  if (!stream) throw new Error("Altium PCB is missing its pad stream")
  const bytes = Uint8Array.from(stream.content)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 0
  let padIndex = 0
  while (offset < bytes.length) {
    if (view.getUint8(offset++) !== 2)
      throw new Error("Invalid Altium pad record")
    const expansion = expansions.get(padIndex++)
    for (let subrecord = 0; subrecord < 6; subrecord++) {
      if (offset + 4 > bytes.length)
        throw new Error("Truncated Altium pad framing")
      const length = view.getUint32(offset, true) & 0xffffff
      offset += 4
      if (offset + length > bytes.length)
        throw new Error("Truncated Altium pad payload")
      if (subrecord === 4 && expansion) {
        if (length < 110) throw new Error("Truncated Altium pad geometry")
        view.setInt32(offset + 86, expansion.units, true)
        view.setUint8(offset + 101, expansion.mode)
      }
      offset += length
    }
  }
  if (padIndex !== pads.length)
    throw new Error("Altium pad count changed during serialization")
  stream.content = bytes
  stream.size = bytes.byteLength
  return new Uint8Array(
    CFB.write(compound, { fileType: "cfb", type: "buffer" }),
  )
}
