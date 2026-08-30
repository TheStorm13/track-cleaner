import {
  XMLBuilder,
  XMLParser,
  XMLValidator,
  type XmlBuilderOptions,
  type X2jOptions,
} from "fast-xml-parser";

export type XmlAttributes = Record<string, string>;

export interface OrderedXmlNode {
  [key: string]: OrderedXmlNode[] | XmlAttributes | string | undefined;
}

const parserOptions: X2jOptions = {
  preserveOrder: true,
  ignoreAttributes: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  cdataPropName: "#cdata",
  commentPropName: "#comment",
  processEntities: false,
  maxNestedTags: 256,
};

const builderOptions: XmlBuilderOptions = {
  preserveOrder: true,
  ignoreAttributes: false,
  format: false,
  suppressEmptyNode: false,
  cdataPropName: "#cdata",
  commentPropName: "#comment",
  processEntities: false,
};

const parser = new XMLParser(parserOptions);
const builder = new XMLBuilder(builderOptions);

export interface XmlSyntaxIssue {
  readonly message: string;
  readonly line: number | null;
  readonly column: number | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isXmlAttributes(value: unknown): value is XmlAttributes {
  return (
    isRecord(value) && Object.values(value).every((attribute) => typeof attribute === "string")
  );
}

function isOrderedXmlNode(value: unknown): value is OrderedXmlNode {
  if (!isRecord(value)) {
    return false;
  }

  return Object.entries(value).every(([key, child]) => {
    if (key === ":@") {
      return isXmlAttributes(child);
    }
    if (key.startsWith("#")) {
      return typeof child === "string";
    }
    return Array.isArray(child) && child.every(isOrderedXmlNode);
  });
}

function syntaxIssue(result: unknown): XmlSyntaxIssue | null {
  if (result === true) {
    return null;
  }
  if (!isRecord(result) || !isRecord(result.err)) {
    return { message: "Некорректный XML.", line: null, column: null };
  }

  return {
    message: typeof result.err.msg === "string" ? result.err.msg : "Некорректный XML.",
    line: typeof result.err.line === "number" ? result.err.line : null,
    column: typeof result.err.col === "number" ? result.err.col : null,
  };
}

export function validateXmlSyntax(xml: string): XmlSyntaxIssue | null {
  if (/<!DOCTYPE\s/i.test(xml)) {
    return {
      message: "Объявления DOCTYPE в GPX-файлах не поддерживаются.",
      line: null,
      column: null,
    };
  }

  return syntaxIssue(XMLValidator.validate(xml));
}

export function parseOrderedXml(xml: string): readonly OrderedXmlNode[] {
  const parsed: unknown = parser.parse(xml);
  if (!Array.isArray(parsed) || !parsed.every(isOrderedXmlNode)) {
    throw new Error("XML parser returned an unexpected ordered-tree shape.");
  }
  return parsed;
}

export function buildOrderedXml(tree: readonly OrderedXmlNode[]): string {
  return builder.build(tree);
}

export function xmlElementName(node: OrderedXmlNode): string | null {
  return (
    Object.keys(node).find(
      (key) => key !== ":@" && key !== "?xml" && !key.startsWith("#"),
    ) ?? null
  );
}

export function xmlLocalName(qualifiedName: string): string {
  const colon = qualifiedName.indexOf(":");
  return colon === -1 ? qualifiedName : qualifiedName.slice(colon + 1);
}

export function xmlChildren(node: OrderedXmlNode): readonly OrderedXmlNode[] {
  const elementName = xmlElementName(node);
  const children = elementName === null ? undefined : node[elementName];
  return Array.isArray(children) ? children : [];
}

export function xmlAttributes(node: OrderedXmlNode): Readonly<XmlAttributes> {
  const attributes = node[":@"];
  return isXmlAttributes(attributes) ? attributes : {};
}

export function xmlText(node: OrderedXmlNode): string {
  return xmlChildren(node)
    .map((child) => child["#text"])
    .filter((value): value is string => typeof value === "string")
    .join("");
}

export function childElements(node: OrderedXmlNode, localName: string): OrderedXmlNode[] {
  return xmlChildren(node).filter((child) => {
    const name = xmlElementName(child);
    return name !== null && xmlLocalName(name) === localName;
  });
}

export function firstChildElement(
  node: OrderedXmlNode,
  localName: string,
): OrderedXmlNode | null {
  return childElements(node, localName)[0] ?? null;
}
