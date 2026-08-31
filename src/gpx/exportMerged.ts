import type { MergedTrack } from "../domain/model";
import type { LoadedGpxFile } from "../app/sessionReducer";
import {
  buildOrderedXml,
  xmlAttributes,
  xmlChildren,
  xmlElementName,
  xmlLocalName,
  type OrderedXmlNode,
  type XmlAttributes,
} from "./xml";

const UTF8_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';
const TRACK_FIELDS = new Set(["name", "cmt", "desc", "src", "link", "number", "type", "extensions", "trkseg"]);
const GPX10_METADATA_FIELDS = new Set(["name", "desc", "author", "email", "url", "urlname", "time", "keywords", "bounds"]);

interface DocumentContext {
  readonly file: LoadedGpxFile;
  readonly root: OrderedXmlNode;
  readonly prefixMap: ReadonlyMap<string, string>;
  readonly nodeIds: ReadonlyMap<OrderedXmlNode, string>;
}

function element(name: string, text?: string): OrderedXmlNode {
  return { [name]: text === undefined ? [] : [{ "#text": text }] };
}

function rootNode(file: LoadedGpxFile): OrderedXmlNode {
  const root = file.source.xmlTree.find((node) => {
    const name = xmlElementName(node);
    return name !== null && xmlLocalName(name) === "gpx";
  });
  if (root === undefined) throw new Error(`Document ${file.id} has no GPX root.`);
  return root;
}

function rootNamespaces(root: OrderedXmlNode): Map<string, string> {
  const namespaces = new Map<string, string>();
  for (const [name, value] of Object.entries(xmlAttributes(root))) {
    if (name === "@_xmlns") namespaces.set("", value);
    else if (name.startsWith("@_xmlns:")) namespaces.set(name.slice(8), value);
  }
  return namespaces;
}

function importedPrefixMaps(files: readonly LoadedGpxFile[], roots: readonly OrderedXmlNode[]): {
  readonly outputAttributes: XmlAttributes;
  readonly maps: readonly ReadonlyMap<string, string>[];
} {
  const outputAttributes: XmlAttributes = { ...xmlAttributes(roots[0] as OrderedXmlNode) };
  const claimed = rootNamespaces(roots[0] as OrderedXmlNode);
  let collisionNumber = 2;
  const maps = roots.map((root, documentIndex) => {
    const mapping = new Map<string, string>();
    for (const [prefix, uri] of rootNamespaces(root)) {
      if (prefix === "") continue;
      const current = claimed.get(prefix);
      if (current === undefined || current === uri) {
        claimed.set(prefix, uri);
        outputAttributes[`@_xmlns:${prefix}`] = uri;
        mapping.set(prefix, prefix);
        continue;
      }
      let replacement = `${prefix}_${collisionNumber++}`;
      while (claimed.has(replacement)) replacement = `${prefix}_${collisionNumber++}`;
      claimed.set(replacement, uri);
      outputAttributes[`@_xmlns:${replacement}`] = uri;
      mapping.set(prefix, replacement);
    }
    if (documentIndex > 0 && files[documentIndex]?.source.projection.rootNamespace !== files[0]?.source.projection.rootNamespace) {
      // Unprefixed GPX elements intentionally adopt the primary output version/namespace.
    }
    return mapping;
  });
  return { outputAttributes, maps };
}

function renamedName(name: string, prefixMap: ReadonlyMap<string, string>): string {
  const attributePrefix = name.startsWith("@_") ? "@_" : "";
  const qualified = attributePrefix === "" ? name : name.slice(2);
  const colon = qualified.indexOf(":");
  if (colon < 0 || qualified.startsWith("xmlns:")) return name;
  const prefix = qualified.slice(0, colon);
  const replacement = prefixMap.get(prefix);
  return replacement === undefined ? name : `${attributePrefix}${replacement}:${qualified.slice(colon + 1)}`;
}

function cloneImported(
  node: OrderedXmlNode,
  prefixMap: ReadonlyMap<string, string>,
  include: (node: OrderedXmlNode) => boolean = () => true,
): OrderedXmlNode | null {
  if (!include(node)) return null;
  const clone: OrderedXmlNode = {};
  for (const [name, value] of Object.entries(node)) {
    const outputName = renamedName(name, prefixMap);
    if (Array.isArray(value)) {
      clone[outputName] = value.map((child) => cloneImported(child, prefixMap, include)).filter((child): child is OrderedXmlNode => child !== null);
    } else if (typeof value === "object" && value !== null) {
      clone[outputName] = Object.fromEntries(Object.entries(value).map(([attribute, content]) => [renamedName(attribute, prefixMap), content]));
    } else clone[outputName] = value;
  }
  return clone;
}

function sourceNodeLookup(file: LoadedGpxFile): ReadonlyMap<OrderedXmlNode, string> {
  return new Map(Array.from(file.source.sourceNodes, ([id, node]) => [node, id]));
}

function replaceNamedChildren(node: OrderedXmlNode, values: ReadonlyMap<string, string>): OrderedXmlNode {
  const name = xmlElementName(node);
  if (name === null) return node;
  const retained = xmlChildren(node).filter((child) => {
    const childName = xmlElementName(child);
    return childName === null || !values.has(xmlLocalName(childName));
  });
  return { ...node, [name]: [...Array.from(values, ([childName, text]) => element(childName, text)), ...retained] };
}

function extensionChildren(node: OrderedXmlNode): readonly OrderedXmlNode[] {
  const extension = xmlChildren(node).find((child) => {
    const name = xmlElementName(child);
    return name !== null && xmlLocalName(name) === "extensions";
  });
  return extension === undefined ? [] : xmlChildren(extension);
}

export function serializeMergedResult(
  files: readonly LoadedGpxFile[],
  resultTrack: MergedTrack,
): Uint8Array {
  if (files.length === 0) throw new Error("No source documents are available for export.");
  const byId = new Map(files.map((file) => [file.id, file]));
  const orderedFiles = resultTrack.sourceDocumentIds.map((id) => byId.get(id)).filter((file): file is LoadedGpxFile => file !== undefined);
  if (orderedFiles.length !== files.length) throw new Error("Export sources do not match the processed documents.");
  const roots = orderedFiles.map(rootNode);
  const namespacePlan = importedPrefixMaps(orderedFiles, roots);
  const contexts: DocumentContext[] = orderedFiles.map((file, index) => ({ file, root: roots[index] as OrderedXmlNode, prefixMap: namespacePlan.maps[index] as ReadonlyMap<string, string>, nodeIds: sourceNodeLookup(file) }));
  const contextsByDocumentId = new Map(contexts.map((context) => [context.file.id, context]));
  const primary = contexts[0] as DocumentContext;
  const retainedPointIds = new Map<string, Set<string>>();
  for (const segment of resultTrack.segments) for (const point of segment.points) {
    const retained = retainedPointIds.get(point.source.documentId) ?? new Set<string>();
    retained.add(point.source.nodeId);
    retainedPointIds.set(point.source.documentId, retained);
  }

  const mergedTrackChildren: OrderedXmlNode[] = [element("name", "Merged Track")];
  const sourceTracks: { context: DocumentContext; node: OrderedXmlNode }[] = [];
  const seenTracks = new Set<string>();
  const addSourceTrack = (context: DocumentContext, sourceNodeId: string): void => {
    const key = `${context.file.id}:${sourceNodeId}`;
    if (seenTracks.has(key)) return;
    const node = context.file.source.sourceNodes.get(sourceNodeId as `xml-${number}`);
    if (node !== undefined) sourceTracks.push({ context, node });
    seenTracks.add(key);
  };
  for (const segment of resultTrack.segments) {
    if (segment.source === null) {
      const pointIdsByDocument = new Map<string, Set<string>>();
      const pointNodes = segment.points.map((point) => {
        const pointIds = pointIdsByDocument.get(point.source.documentId) ?? new Set<string>();
        pointIds.add(point.source.nodeId);
        pointIdsByDocument.set(point.source.documentId, pointIds);
        const context = contextsByDocumentId.get(point.source.documentId);
        const pointNode = context?.file.source.sourceNodes.get(point.source.nodeId as `xml-${number}`);
        if (context === undefined || pointNode === undefined) throw new Error(`Missing source point ${point.source.nodeId}.`);
        const cloned = cloneImported(pointNode, context.prefixMap);
        if (cloned === null) throw new Error(`Unable to clone source point ${point.source.nodeId}.`);
        return cloned;
      });
      const segmentExtensionContent: OrderedXmlNode[] = [];
      for (const context of contexts) {
        const pointIds = pointIdsByDocument.get(context.file.id);
        if (pointIds === undefined) continue;
        for (const track of context.file.source.projection.tracks) {
          let trackContributes = false;
          for (const sourceSegment of track.segments) {
            if (!sourceSegment.points.some((point) => pointIds.has(point.sourceNodeId))) continue;
            trackContributes = true;
            const segmentNode = context.file.source.sourceNodes.get(sourceSegment.sourceNodeId);
            if (segmentNode !== undefined) {
              segmentExtensionContent.push(...extensionChildren(segmentNode)
                .map((item) => cloneImported(item, context.prefixMap))
                .filter((item): item is OrderedXmlNode => item !== null));
            }
          }
          if (trackContributes) addSourceTrack(context, track.sourceNodeId);
        }
      }
      if (segmentExtensionContent.length > 0) pointNodes.push({ extensions: segmentExtensionContent });
      mergedTrackChildren.push({ trkseg: pointNodes });
      continue;
    }
    const source = segment.source;
    const context = contextsByDocumentId.get(source.documentId);
    const segmentNode = context?.file.source.sourceNodes.get(source.nodeId as `xml-${number}`);
    if (context === undefined || segmentNode === undefined) throw new Error(`Missing source segment ${source.nodeId}.`);
    for (const track of context.file.source.projection.tracks) {
      if (!track.segments.some((candidate) => candidate.sourceNodeId === source.nodeId)) continue;
      const key = `${context.file.id}:${track.sourceNodeId}`;
      if (!seenTracks.has(key)) {
        addSourceTrack(context, track.sourceNodeId);
      }
      break;
    }
    const retained = retainedPointIds.get(context.file.id) ?? new Set<string>();
    const cloned = cloneImported(segmentNode, context.prefixMap, (node) => {
      const name = xmlElementName(node);
      if (name === null || xmlLocalName(name) !== "trkpt") return true;
      const id = context.nodeIds.get(node);
      return id !== undefined && retained.has(id);
    });
    if (cloned !== null) mergedTrackChildren.push(cloned);
  }

  const trackExtensionContent: OrderedXmlNode[] = [];
  for (const { context, node } of sourceTracks) {
    for (const child of xmlChildren(node)) {
      const name = xmlElementName(child);
      if (name === null) continue;
      const localName = xmlLocalName(name);
      if (localName === "extensions") {
        trackExtensionContent.push(...extensionChildren(node).map((item) => cloneImported(item, context.prefixMap)).filter((item): item is OrderedXmlNode => item !== null));
      } else if (!TRACK_FIELDS.has(localName)) {
        const cloned = cloneImported(child, context.prefixMap);
        if (cloned !== null) mergedTrackChildren.push(cloned);
      }
    }
  }
  if (trackExtensionContent.length > 0) mergedTrackChildren.push({ extensions: trackExtensionContent });
  const mergedTrackNode: OrderedXmlNode = { trk: mergedTrackChildren };

  const outputChildren: OrderedXmlNode[] = [];
  const rootExtensionContent: OrderedXmlNode[] = [];
  for (const [contextIndex, context] of contexts.entries()) {
    for (const child of xmlChildren(context.root)) {
      const name = xmlElementName(child);
      if (name === null) {
        if (contextIndex === 0) outputChildren.push(cloneImported(child, context.prefixMap) as OrderedXmlNode);
        continue;
      }
      const localName = xmlLocalName(name);
      if (localName === "trk") continue;
      if (localName === "extensions") {
        rootExtensionContent.push(...extensionChildren(context.root).map((item) => cloneImported(item, context.prefixMap)).filter((item): item is OrderedXmlNode => item !== null));
        continue;
      }
      if (contextIndex > 0 && localName !== "wpt" && localName !== "rte" && (GPX10_METADATA_FIELDS.has(localName) || localName === "metadata")) continue;
      let cloned = cloneImported(child, context.prefixMap);
      if (contextIndex === 0 && localName === "metadata" && cloned !== null) cloned = replaceNamedChildren(cloned, new Map([["name", "Merged Track"], ["desc", resultTrack.description]]));
      if (contextIndex === 0 && primary.file.source.projection.version === "1.0" && (localName === "name" || localName === "desc")) continue;
      if (cloned !== null) outputChildren.push(cloned);
    }
  }
  if (primary.file.source.projection.version === "1.0") outputChildren.unshift(element("name", "Merged Track"), element("desc", resultTrack.description));
  if (primary.file.source.projection.version === "1.1" && !outputChildren.some((child) => { const name = xmlElementName(child); return name !== null && xmlLocalName(name) === "metadata"; })) {
    outputChildren.unshift({ metadata: [element("name", "Merged Track"), element("desc", resultTrack.description)] });
  }
  outputChildren.push(mergedTrackNode);
  if (rootExtensionContent.length > 0) outputChildren.push({ extensions: rootExtensionContent });

  const rootName = xmlElementName(primary.root) as string;
  const rootAttributes = { ...namespacePlan.outputAttributes, "@_version": primary.file.source.projection.version, "@_creator": primary.file.source.projection.creator || "GPX Cleaner" };
  const xml = `${UTF8_DECLARATION}\n${buildOrderedXml([{ [rootName]: outputChildren, ":@": rootAttributes }])}`;
  return new TextEncoder().encode(xml);
}
