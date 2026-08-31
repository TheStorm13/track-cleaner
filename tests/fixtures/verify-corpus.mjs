import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { stdout } from "node:process";
import { fileURLToPath } from "node:url";
import { XMLParser, XMLValidator } from "fast-xml-parser";

const fixtureDirectory = join(dirname(fileURLToPath(import.meta.url)), "gpx");
const manifest = JSON.parse(await readFile(join(fixtureDirectory, "manifest.json"), "utf8"));
const actualFiles = (await readdir(fixtureDirectory)).filter((name) => name.endsWith(".gpx")).sort();
const listedFiles = Object.keys(manifest.fixtures).sort();

assert.deepEqual(actualFiles, listedFiles, "manifest and fixture file lists differ");

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseTagValue: false,
  parseAttributeValue: false,
  removeNSPrefix: true,
});

function asArray(value) {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function counts(root) {
  const tracks = asArray(root.trk);
  const routes = asArray(root.rte);
  return {
    waypoints: asArray(root.wpt).length,
    routes: routes.length,
    routePoints: routes.reduce((total, route) => total + asArray(route.rtept).length, 0),
    tracks: tracks.length,
    segments: tracks.reduce((total, track) => total + asArray(track.trkseg).length, 0),
    trackPoints: tracks.reduce(
      (total, track) => total + asArray(track.trkseg).reduce((subtotal, segment) => subtotal + asArray(segment.trkpt).length, 0),
      0,
    ),
  };
}

function decodeNumericEntities(value) {
  return value.replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code) =>
    String.fromCodePoint(code.toLowerCase().startsWith("x") ? Number.parseInt(code.slice(1), 16) : Number.parseInt(code, 10)),
  );
}

for (const [filename, expected] of Object.entries(manifest.fixtures)) {
  const bytes = await readFile(join(fixtureDirectory, filename));
  const source = bytes.toString(filename.includes("iso-8859-1") ? "latin1" : "utf8");
  const validation = XMLValidator.validate(source);
  if (validation !== true) {
    assert.equal(expected.validXml, false, `${filename}: unexpected malformed XML`);
    continue;
  }
  assert.equal(expected.validXml, true, `${filename}: expected malformed XML`);
  const parsed = parser.parse(source);
  const root = parsed.gpx;
  assert.ok(root, `${filename}: root is not gpx`);
  assert.equal(root["@_version"], expected.gpxVersion, `${filename}: GPX version`);
  const rootNamespace = source.match(/<gpx\b[^>]*\sxmlns=(["'])(.*?)\1/i)?.[2] ?? "";
  assert.equal(rootNamespace, expected.rootNamespace, `${filename}: root namespace`);
  assert.deepEqual(counts(root), expected.counts, `${filename}: element counts`);
  const searchable = `${source}\n${decodeNumericEntities(source)}\n${JSON.stringify(parsed)}`;
  for (const required of expected.requiredValues ?? []) assert.ok(searchable.includes(required), `${filename}: missing value ${required}`);
  for (const uri of expected.requiredNamespaceUris ?? []) assert.ok(source.includes(uri), `${filename}: missing namespace URI ${uri}`);
}

stdout.write(`Verified ${listedFiles.length} GPX compatibility fixtures.\n`);
