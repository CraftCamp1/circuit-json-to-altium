import { createPcbNetEntries } from "./create-pcb-net-entries"
import { asString, byType, sanitizeField } from "./format"
import type { CircuitElement } from "./types"

/** Keep scope expressions literal: membership functions interpret * and ? as wildcards. */
function queryString(value: string): string {
  if (/[\r\n|*?]/u.test(value)) {
    throw new Error(
      `Cannot represent keepout exclusion query name: ${JSON.stringify(value)}`,
    )
  }
  return `'${value.replaceAll("'", "''")}'`
}

export function createPcbKeepoutExclusionRule({
  circuitJson,
  excludedComponentIds,
  unionIndex,
}: {
  circuitJson: CircuitElement[]
  excludedComponentIds: string[]
  unionIndex: number
}): string {
  const components = byType(circuitJson, "pcb_component")
  const sources = new Map<unknown, CircuitElement>()
  for (const source of byType(circuitJson, "source_component")) {
    const id = source.source_component_id
    if (!sources.has(id)) sources.set(id, source)
  }
  const componentIndex = new Map<unknown, number>()
  const nameCounts = new Map<string, number>()
  const names = components.map((component, index) => {
    const id = component.pcb_component_id
    if (!componentIndex.has(id)) componentIndex.set(id, index)
    const source = sources.get(component.source_component_id)
    const name = sanitizeField(source?.name) || `Component-${index + 1}`
    const key = name.toLowerCase()
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1)
    return name
  })
  const sourceIds = new Set<string>()
  const excludedNames = [...new Set(excludedComponentIds)].map((id) => {
    const index = componentIndex.get(id)
    if (index === undefined)
      throw new Error(
        `Keepout exclusion references missing PCB component ${id}`,
      )
    const name = names[index]!
    if (nameCounts.get(name.toLowerCase()) !== 1) {
      throw new Error(
        `Keepout exclusion has ambiguous Altium component name ${name}`,
      )
    }
    sourceIds.add(asString(components[index]!.source_component_id))
    return queryString(name)
  })
  const portIds = new Set(
    byType(circuitJson, "source_port")
      .filter((port) => sourceIds.has(asString(port.source_component_id)))
      .map((port) => asString(port.source_port_id)),
  )
  const nets = createPcbNetEntries(circuitJson)
    .filter((net) => net.sourcePortIds.some((id) => portIds.has(id)))
    .map((net) => queryString(net.name))
  // tscircuit checks also exempt routed traces connected to excluded components.
  // Do not exempt unrelated pads or pours just because they share one of these nets.
  const scope = [`InComponent(${excludedNames.join(", ")})`]
  if (nets.length)
    scope.push(`((IsTrack Or IsArc) And InNet(${nets.join(", ")}))`)
  return [
    "|RECORD=Rule",
    "BINARYRECORDTYPE=0",
    "RULEKIND=Clearance",
    "NETSCOPE=AnyNet",
    "LAYERKIND=SameLayer",
    `SCOPE1EXPRESSION=IsKeepOut And InUnion(${unionIndex})`,
    `SCOPE2EXPRESSION=${scope.join(" Or ")}`,
    `NAME=TscircuitKeepoutExclusion${unionIndex}`,
    "ENABLED=TRUE",
    `PRIORITY=${unionIndex}`,
    "GAP=0mil",
    "DEFINEDBYLOGICALDOCUMENT=FALSE",
  ].join("|")
}
