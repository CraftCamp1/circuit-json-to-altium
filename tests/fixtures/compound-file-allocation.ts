import CFB from "cfb"

export const FREESECT = 0xffffffff

export function readCompoundFileAllocation(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const sectorSize = 2 ** view.getUint16(0x1e, true)
  const entriesPerSector = sectorSize / 4
  const sectorCount = bytes.length / sectorSize - 1
  const readSector = (id: number) => {
    if (!Number.isInteger(id) || id < 0 || id >= sectorCount) {
      throw new Error(`Allocation table references missing sector ${id}`)
    }
    return Array.from({ length: entriesPerSector }, (_, index) =>
      view.getUint32((id + 1) * sectorSize + index * 4, true),
    )
  }
  const fatSectorCount = view.getUint32(0x2c, true)
  const fatSectors = Array.from({ length: 109 }, (_, index) =>
    view.getUint32(0x4c + index * 4, true),
  ).filter((id) => id < sectorCount)
  let difat = view.getUint32(0x44, true)
  for (let index = 0; index < view.getUint32(0x48, true); index++) {
    const entries = readSector(difat)
    difat = entries.pop()!
    fatSectors.push(...entries.filter((id) => id < sectorCount))
  }
  if (fatSectors.length !== fatSectorCount) {
    throw new Error("Missing FAT sectors")
  }
  const fat = fatSectors.flatMap(readSector)
  const miniFat: number[] = []
  let miniFatSector = view.getUint32(0x3c, true)
  for (let index = 0; index < view.getUint32(0x40, true); index++) {
    miniFat.push(...readSector(miniFatSector))
    miniFatSector = fat[miniFatSector]!
  }
  // Read the root stream size through the independent CFB parser.
  const root = CFB.read(bytes, { type: "buffer" }).FileIndex.find(
    (entry) => entry.type === 5,
  )!
  const miniSectorCount = Math.ceil(root.size / 2 ** view.getUint16(0x20, true))
  return { sectorCount, miniSectorCount, fat, miniFat }
}

export function renderCompoundFileAllocation(
  documents: Array<{ filename: string; content: Uint8Array }>,
): string {
  const panels = documents.flatMap(({ filename, content }, documentIndex) => {
    const allocation = readCompoundFileAllocation(content)
    return [
      { name: "FAT", entries: allocation.fat, used: allocation.sectorCount },
      {
        name: "MiniFAT",
        entries: allocation.miniFat,
        used: allocation.miniSectorCount,
      },
    ].map(({ name, entries, used }, tableIndex) => {
      const unused = entries.slice(used)
      const invalid = unused.filter((entry) => entry !== FREESECT).length
      const cells = entries.map((entry, index) => {
        const color =
          index < used ? "#94a3b8" : entry === FREESECT ? "#22c55e" : "#ef4444"
        return `<rect x="${(index % 16) * 18}" y="${Math.floor(index / 16) * 18}" width="16" height="16" fill="${color}"/>`
      })
      return `<g transform="translate(${24 + tableIndex * 340} ${130 + documentIndex * 240})">
        <text y="-36" font-size="18">${filename} / ${name}</text>
        <text y="-14" font-size="14">${unused.length} unused entries; ${invalid} invalid</text>
        ${cells.join("\n")}
      </g>`
    })
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="704" height="${110 + documents.length * 240}" viewBox="0 0 704 ${110 + documents.length * 240}">
    <rect width="100%" height="100%" fill="white"/>
    <g font-family="sans-serif" fill="#0f172a">
      <text x="24" y="30" font-size="22">Compound-file allocation — outline-only board</text>
      <text x="24" y="54" font-size="14">Gray: in range · Green: unused FREESECT · Red: unused but allocated</text>
      ${panels.join("\n")}
    </g>
  </svg>`
}
