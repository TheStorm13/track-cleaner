import {
  NO_GPX_TRANSFORMATIONS,
  type GpxDocument,
  type GpxTransformationPlan,
  type SourceNodeId,
} from "./model";
import { buildOrderedXml, xmlElementName, type OrderedXmlNode } from "./xml";

const UTF8_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';

function cloneNode(
  node: OrderedXmlNode,
  sourceIds: ReadonlyMap<OrderedXmlNode, SourceNodeId>,
  removed: ReadonlySet<SourceNodeId>,
): OrderedXmlNode | null {
  const id = sourceIds.get(node);
  if (id !== undefined && removed.has(id)) {
    return null;
  }

  const clone: OrderedXmlNode = {};
  for (const [key, value] of Object.entries(node)) {
    if (Array.isArray(value)) {
      clone[key] = value
        .map((child) => cloneNode(child, sourceIds, removed))
        .filter((child): child is OrderedXmlNode => child !== null);
    } else if (typeof value === "object" && value !== null) {
      clone[key] = { ...value };
    } else {
      clone[key] = value;
    }
  }
  return clone;
}

function sourceIdLookup(document: GpxDocument): ReadonlyMap<OrderedXmlNode, SourceNodeId> {
  const lookup = new Map<OrderedXmlNode, SourceNodeId>();
  for (const [id, node] of document.sourceNodes) {
    lookup.set(node, id);
  }
  return lookup;
}

function serializeTreeWithoutDeclaration(tree: readonly OrderedXmlNode[]): string {
  const content = tree.filter((node) => !("?xml" in node));
  return buildOrderedXml(content).trimStart();
}

export function serializeGpx(
  document: GpxDocument,
  plan: GpxTransformationPlan = NO_GPX_TRANSFORMATIONS,
): string {
  const knownIds = document.sourceNodes;
  for (const id of plan.removeSourceNodeIds) {
    if (!knownIds.has(id)) {
      throw new Error(`Transformation references unknown source node ${id}.`);
    }
  }

  const removed = new Set(plan.removeSourceNodeIds);
  const sourceIds = sourceIdLookup(document);
  const transformed = document.xmlTree
    .map((node) => cloneNode(node, sourceIds, removed))
    .filter((node): node is OrderedXmlNode => node !== null);

  if (!transformed.some((node) => xmlElementName(node) !== null)) {
    throw new Error("Transformation removed the GPX root element.");
  }

  return `${UTF8_DECLARATION}\n${serializeTreeWithoutDeclaration(transformed)}`;
}

export function serializeGpxBytes(
  document: GpxDocument,
  plan: GpxTransformationPlan = NO_GPX_TRANSFORMATIONS,
): Uint8Array {
  return new TextEncoder().encode(serializeGpx(document, plan));
}
