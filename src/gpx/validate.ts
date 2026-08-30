import type { GpxVersion } from "./model";
import {
  firstChildElement,
  xmlAttributes,
  xmlChildren,
  xmlElementName,
  xmlLocalName,
  xmlText,
  type OrderedXmlNode,
} from "./xml";

export type GpxDiagnosticCode =
  | "MALFORMED_XML"
  | "UNSUPPORTED_XML_FEATURE"
  | "INVALID_ROOT"
  | "UNSUPPORTED_GPX_VERSION"
  | "INVALID_GPX_NAMESPACE"
  | "MISSING_CREATOR"
  | "INVALID_COORDINATE"
  | "INVALID_ELEVATION"
  | "INVALID_TIMESTAMP";

export interface GpxDiagnostic {
  readonly code: GpxDiagnosticCode;
  readonly severity: "error" | "warning";
  readonly message: string;
  readonly line?: number;
  readonly column?: number;
}

const VERSION_NAMESPACES: Record<GpxVersion, string> = {
  "1.0": "http://www.topografix.com/GPX/1/0",
  "1.1": "http://www.topografix.com/GPX/1/1",
};

export interface ValidatedRoot {
  readonly root: OrderedXmlNode;
  readonly version: GpxVersion;
  readonly creator: string;
  readonly namespace: string;
  readonly diagnostics: readonly GpxDiagnostic[];
}

function rootElement(tree: readonly OrderedXmlNode[]): OrderedXmlNode | null {
  return (
    tree.find((node) => {
      const name = xmlElementName(node);
      return name !== null && xmlLocalName(name) === "gpx";
    }) ?? null
  );
}

function namespaceForRoot(root: OrderedXmlNode): string {
  const name = xmlElementName(root);
  if (name === null) {
    return "";
  }
  const colon = name.indexOf(":");
  const prefix = colon === -1 ? "" : name.slice(0, colon);
  return xmlAttributes(root)[prefix === "" ? "@_xmlns" : `@_xmlns:${prefix}`] ?? "";
}

function validateKnownValues(root: OrderedXmlNode): GpxDiagnostic[] {
  const diagnostics: GpxDiagnostic[] = [];
  const pointNodes = [
    ...xmlChildren(root).filter((node) => xmlElementName(node) === "wpt"),
    ...xmlChildren(root)
      .filter((node) => xmlElementName(node) === "rte")
      .flatMap((route) => xmlChildren(route).filter((node) => xmlElementName(node) === "rtept")),
    ...xmlChildren(root)
      .filter((node) => xmlElementName(node) === "trk")
      .flatMap((track) =>
        xmlChildren(track).filter((node) => xmlElementName(node) === "trkseg"),
      )
      .flatMap((segment) =>
        xmlChildren(segment).filter((node) => xmlElementName(node) === "trkpt"),
      ),
  ];

  for (const node of pointNodes) {
    const localName = xmlElementName(node) ?? "point";
    const attributes = xmlAttributes(node);
    const latitude = Number(attributes["@_lat"]);
    const longitude = Number(attributes["@_lon"]);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      diagnostics.push({
        code: "INVALID_COORDINATE",
        severity: "error",
        message: `${localName} latitude must be a finite number between -90 and 90.`,
      });
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      diagnostics.push({
        code: "INVALID_COORDINATE",
        severity: "error",
        message: `${localName} longitude must be a finite number between -180 and 180.`,
      });
    }

    const elevationNode = firstChildElement(node, "ele");
    if (elevationNode !== null && !Number.isFinite(Number(xmlText(elevationNode).trim()))) {
      diagnostics.push({
        code: "INVALID_ELEVATION",
        severity: "error",
        message: `${localName} elevation must be a finite number when present.`,
      });
    }

    const timeNode = firstChildElement(node, "time");
    if (timeNode !== null && !isValidTimestamp(xmlText(timeNode).trim())) {
      diagnostics.push({
        code: "INVALID_TIMESTAMP",
        severity: "error",
        message: `${localName} time must be a valid ISO 8601 timestamp.`,
      });
    }
  }

  const metadata = firstChildElement(root, "metadata");
  const documentTime =
    metadata === null ? firstChildElement(root, "time") : firstChildElement(metadata, "time");
  if (documentTime !== null && !isValidTimestamp(xmlText(documentTime).trim())) {
    diagnostics.push({
      code: "INVALID_TIMESTAMP",
      severity: "error",
      message: "Время в метаданных GPX должно соответствовать формату ISO 8601.",
    });
  }
  return diagnostics;
}

function isValidTimestamp(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/i.test(value)) {
    return false;
  }
  const explicitZone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
  return !Number.isNaN(Date.parse(explicitZone ? value : `${value}Z`));
}

export function validateGpxTree(tree: readonly OrderedXmlNode[]): ValidatedRoot | GpxDiagnostic[] {
  const root = rootElement(tree);
  if (root === null) {
    return [{ code: "INVALID_ROOT", severity: "error", message: "Не найден корневой элемент GPX." }];
  }

  const attributes = xmlAttributes(root);
  const rawVersion = attributes["@_version"];
  if (rawVersion !== "1.0" && rawVersion !== "1.1") {
    return [
      {
        code: "UNSUPPORTED_GPX_VERSION",
        severity: "error",
        message: `Поддерживаются версии GPX 1.0 и 1.1; получено: ${rawVersion ?? "не указано"}.`,
      },
    ];
  }

  const namespace = namespaceForRoot(root);
  if (namespace !== VERSION_NAMESPACES[rawVersion]) {
    return [
      {
        code: "INVALID_GPX_NAMESPACE",
        severity: "error",
        message: `GPX ${rawVersion} должен использовать пространство имён ${VERSION_NAMESPACES[rawVersion]}.`,
      },
    ];
  }

  const diagnostics = validateKnownValues(root);
  const creator = attributes["@_creator"] ?? "";
  if (creator.trim() === "") {
    diagnostics.push({
      code: "MISSING_CREATOR",
      severity: "warning",
      message: "В GPX не указан создатель; он потребуется при экспорте.",
    });
  }

  return { root, version: rawVersion, creator, namespace, diagnostics };
}
