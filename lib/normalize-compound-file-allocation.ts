const FREESECT = 0xffffffff

/**
 * SheetJS CFB pads FAT and MiniFAT sectors with ENDOFCHAIN. MS-CFB requires
 * unused entries to be FREESECT. Normalize the final serialized document,
 * after any stream rewrites, without touching live chains or stream data.
 */
export function normalizeCompoundFileAllocation(bytes: Uint8Array): Uint8Array {
  const output = new Uint8Array(bytes)
  const view = new DataView(output.buffer)
  const sectorShift = view.getUint16(0x1e, true)
  const miniSectorShift = view.getUint16(0x20, true)
  if ((sectorShift !== 9 && sectorShift !== 12) || miniSectorShift !== 6) {
    throw new Error("Unsupported compound-file sector size")
  }
  const sectorSize = 2 ** sectorShift
  const entriesPerSector = sectorSize / 4
  const sectorCount = output.length / sectorSize - 1
  if (!Number.isInteger(sectorCount) || sectorCount < 1) {
    throw new Error("Truncated compound-file sectors")
  }
  const sectorOffset = (id: number) => {
    if (!Number.isInteger(id) || id < 0 || id >= sectorCount) {
      throw new Error(`Compound-file sector ${id} is outside the file`)
    }
    return (id + 1) * sectorSize
  }

  const fatSectorCount = view.getUint32(0x2c, true)
  const fatSectors: number[] = []
  const readFatSectorIds = (offset: number, count: number) => {
    for (
      let index = 0;
      index < count && fatSectors.length < fatSectorCount;
      index++
    ) {
      const id = view.getUint32(offset + index * 4, true)
      if (id !== FREESECT) {
        sectorOffset(id)
        fatSectors.push(id)
      }
    }
  }
  readFatSectorIds(0x4c, 109)
  let difat = view.getUint32(0x44, true)
  for (let index = 0; index < view.getUint32(0x48, true); index++) {
    const offset = sectorOffset(difat)
    readFatSectorIds(offset, entriesPerSector - 1)
    difat = view.getUint32(offset + sectorSize - 4, true)
  }
  if (fatSectors.length !== fatSectorCount) {
    throw new Error("Compound file is missing FAT sectors")
  }
  const fatEntry = (id: number) => {
    const fatSector = fatSectors[Math.floor(id / entriesPerSector)]
    if (fatSector === undefined)
      throw new Error("Missing compound-file FAT entry")
    return view.getUint32(
      sectorOffset(fatSector) + (id % entriesPerSector) * 4,
      true,
    )
  }
  const freeUnusedEntries = (sector: number, firstUnused: number) => {
    const offset = sectorOffset(sector)
    for (
      let index = Math.max(0, firstUnused);
      index < entriesPerSector;
      index++
    ) {
      view.setUint32(offset + index * 4, FREESECT, true)
    }
  }
  for (const [index, sector] of fatSectors.entries()) {
    freeUnusedEntries(sector, sectorCount - index * entriesPerSector)
  }

  const miniFatSectorCount = view.getUint32(0x40, true)
  if (miniFatSectorCount > 0) {
    const rootOffset = sectorOffset(view.getUint32(0x30, true))
    const rootStreamSize =
      view.getUint16(0x1a, true) === 4
        ? Number(view.getBigUint64(rootOffset + 0x78, true))
        : view.getUint32(rootOffset + 0x78, true)
    const miniSectorCount = Math.ceil(rootStreamSize / 2 ** miniSectorShift)
    let miniFat = view.getUint32(0x3c, true)
    for (let index = 0; index < miniFatSectorCount; index++) {
      freeUnusedEntries(miniFat, miniSectorCount - index * entriesPerSector)
      miniFat = fatEntry(miniFat)
    }
  }
  return output
}
