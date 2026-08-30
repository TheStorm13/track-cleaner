import { decodeGpxBytes } from "./encoding";
import type {
  GpxDocument,
  GpxElevation,
  GpxMetadataProjection,
  GpxPointProjection,
  GpxRouteProjection,
  GpxTimestamp,
  GpxTrackProjection,
  GpxTrackSegmentProjection,
  SourceNodeId,
} from "./model";
import { validateGpxTree, type GpxDiagnostic } from "./validate";
import {
  childElements,
  firstChildElement,
  parseOrderedXml,
  validateXmlSyntax,
  xmlAttributes,
  xmlChildren,
  xmlElementName,
  xmlLocalName,
  xmlText,
  type OrderedXmlNode,
} from "./xml";

export type ParseGpxResult =
  | { readonly ok: true; readonly document: GpxDocument; readonly diagnostics: readonly GpxDiagnostic[] }
  | { readonly ok: false; readonly diagnostics: readonly GpxDiagnostic[] };

interface SourceNodeRegistry {
  readonly ids: WeakMap<OrderedXmlNode, SourceNodeId>;
  readonly nodes: ReadonlyMap<SourceNodeId, OrderedXmlNode>;
}

function createSourceNodeRegistry(tree: readonly OrderedXmlNode[]): SourceNodeRegistry {
  const ids = new WeakMap<OrderedXmlNode, SourceNodeId>();
  const nodes = new Map<SourceNodeId, OrderedXmlNode>();
  let nextId = 0;

  const visit = (node: OrderedXmlNode): void => {
    if (xmlElementName(node) !== null) {
      const id: SourceNodeId = `xml-${nextId++}`;
      ids.set(node, id);
      nodes.set(id, node);
    }
    for (const child of xmlChildren(node)) {
      visit(child);
    }
  };
  for (const node of tree) {
    visit(node);
  }
  return { ids, nodes };
}

function sourceNodeId(node: OrderedXmlNode, registry: SourceNodeRegistry): SourceNodeId {
  const id = registry.ids.get(node);
  if (id === undefined) {
    throw new Error("Projected GPX element has no source-node identity.");
  }
  return id;
}

function knownText(node: OrderedXmlNode, name: string): string | null {
  const valueNode = firstChildElement(node, name);
  return valueNode === null ? null : xmlText(valueNode).trim();
}

function timestamp(text: string | null): GpxTimestamp | null {
  if (text === null) {
    return null;
  }
  const hasExplicitZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(text);
  const milliseconds = hasExplicitZone ? Date.parse(text) : Number.NaN;
  return {
    text,
    instant: Number.isNaN(milliseconds) ? null : new Date(milliseconds).toISOString(),
  };
}

function elevation(text: string | null): GpxElevation | null {
  if (text === null) {
    return null;
  }
  return { text, value: Number(text) };
}

function projectPoint(
  node: OrderedXmlNode,
  registry: SourceNodeRegistry,
): GpxPointProjection {
  const attributes = xmlAttributes(node);
  const latitudeText = attributes["@_lat"] ?? "";
  const longitudeText = attributes["@_lon"] ?? "";
  return {
    sourceNodeId: sourceNodeId(node, registry),
    latitudeText,
    longitudeText,
    latitude: Number(latitudeText),
    longitude: Number(longitudeText),
    elevation: elevation(knownText(node, "ele")),
    time: timestamp(knownText(node, "time")),
  };
}

function projectMetadata(root: OrderedXmlNode): GpxMetadataProjection {
  const metadata = firstChildElement(root, "metadata") ?? root;
  return {
    name: knownText(metadata, "name"),
    description: knownText(metadata, "desc"),
    time: timestamp(knownText(metadata, "time")),
  };
}

function projectRoute(
  node: OrderedXmlNode,
  registry: SourceNodeRegistry,
): GpxRouteProjection {
  return {
    sourceNodeId: sourceNodeId(node, registry),
    name: knownText(node, "name"),
    points: childElements(node, "rtept").map((point) => projectPoint(point, registry)),
  };
}

function projectSegment(
  node: OrderedXmlNode,
  registry: SourceNodeRegistry,
): GpxTrackSegmentProjection {
  return {
    sourceNodeId: sourceNodeId(node, registry),
    points: childElements(node, "trkpt").map((point) => projectPoint(point, registry)),
  };
}

function projectTrack(
  node: OrderedXmlNode,
  registry: SourceNodeRegistry,
): GpxTrackProjection {
  return {
    sourceNodeId: sourceNodeId(node, registry),
    name: knownText(node, "name"),
    segments: childElements(node, "trkseg").map((segment) =>
      projectSegment(segment, registry),
    ),
  };
}

function syntaxDiagnostic(xml: string): GpxDiagnostic | null {
  const issue = validateXmlSyntax(xml);
  if (issue === null) {
    return null;
  }
  return {
    code: issue.message.startsWith("DOCTYPE") ? "UNSUPPORTED_XML_FEATURE" : "MALFORMED_XML",
    severity: "error",
    message: issue.message,
    ...(issue.line === null ? {} : { line: issue.line }),
    ...(issue.column === null ? {} : { column: issue.column }),
  };
}

export function parseGpx(xml: string): ParseGpxResult {
  const malformed = syntaxDiagnostic(xml);
  if (malformed !== null) {
    return { ok: false, diagnostics: [malformed] };
  }

  let tree: readonly OrderedXmlNode[];
  try {
    tree = parseOrderedXml(xml);
  } catch (error) {
    return {
      ok: false,
      diagnostics: [
        {
          code: "MALFORMED_XML",
          severity: "error",
          message: error instanceof Error ? error.message : "Unable to parse XML.",
        },
      ],
    };
  }

  const validation = validateGpxTree(tree);
  if (Array.isArray(validation)) {
    return { ok: false, diagnostics: validation };
  }
  if (validation.diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
    return { ok: false, diagnostics: validation.diagnostics };
  }

  const registry = createSourceNodeRegistry(tree);
  const projection = {
    version: validation.version,
    creator: validation.creator,
    rootNamespace: validation.namespace,
    metadata: projectMetadata(validation.root),
    waypoints: childElements(validation.root, "wpt").map((point) =>
      projectPoint(point, registry),
    ),
    routes: childElements(validation.root, "rte").map((route) => projectRoute(route, registry)),
    tracks: childElements(validation.root, "trk").map((track) => projectTrack(track, registry)),
  } as const;

  return {
    ok: true,
    diagnostics: validation.diagnostics,
    document: { xmlTree: tree, projection, sourceNodes: registry.nodes },
  };
}

export function parseGpxBytes(bytes: Uint8Array): ParseGpxResult {
  try {
    return parseGpx(decodeGpxBytes(bytes).text);
  } catch (error) {
    return {
      ok: false,
      diagnostics: [
        {
          code: "MALFORMED_XML",
          severity: "error",
          message: error instanceof Error ? error.message : "Unable to decode GPX input.",
        },
      ],
    };
  }
}

export function countProjectedPoints(document: GpxDocument): number {
  return document.projection.tracks.reduce(
    (total, track) =>
      total + track.segments.reduce((trackTotal, segment) => trackTotal + segment.points.length, 0),
    0,
  );
}

export function orderedElementNames(tree: readonly OrderedXmlNode[]): string[] {
  const names: string[] = [];
  const visit = (nodes: readonly OrderedXmlNode[]): void => {
    for (const node of nodes) {
      const name = xmlElementName(node);
      if (name !== null) {
        names.push(xmlLocalName(name));
      }
      visit(xmlChildren(node));
    }
  };
  visit(tree);
  return names;
}
