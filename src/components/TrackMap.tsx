import { useEffect, useRef, useState } from "react";
import { MapContainer, Polyline, ScaleControl, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { LatLngBoundsExpression } from "leaflet";
import type { LoopId } from "../domain/model";
import type { MapViewModel, TrackLayerVariant } from "../app/mapViewModel";

export interface MapLayerVisibility {
  readonly original: boolean;
  readonly simplified: boolean;
  readonly loops: boolean;
  readonly result: boolean;
}

interface TrackMapProps {
  readonly model: MapViewModel;
  readonly visibility: MapLayerVisibility;
  readonly onLoopToggle: (id: LoopId) => void;
  readonly focusedLoop: { readonly loopId: LoopId; readonly request: number } | null;
}

const TRACK_STYLES: Record<TrackLayerVariant, { color: string; weight: number; opacity: number; dashArray?: string }> = {
  original: { color: "#617b91", weight: 3, opacity: 0.62, dashArray: "8 7" },
  simplified: { color: "#267965", weight: 4, opacity: 0.88 },
  result: { color: "#15937b", weight: 4, opacity: 0.9 },
};

const MAX_MAP_ZOOM = 22;

function MapController({ bounds, fitRequest, focusPositions, focusRequest }: {
  readonly bounds: MapViewModel["bounds"];
  readonly fitRequest: number;
  readonly focusPositions: MapViewModel["loops"][number]["positions"] | null;
  readonly focusRequest: number;
}) {
  const map = useMap();
  const focusPositionsRef = useRef(focusPositions);
  focusPositionsRef.current = focusPositions;
  const boundsKey = bounds?.flat().join(":") ?? "empty";
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false, debounceMoveend: true }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  useEffect(() => {
    map.invalidateSize();
    if (bounds !== null) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
  }, [boundsKey, fitRequest, map]);
  useEffect(() => {
    const positions = focusPositionsRef.current;
    if (positions === null || positions.length === 0) return;
    map.fitBounds(positions, { padding: [28, 28], maxZoom: 20, animate: false });
    map.zoomOut(1, { animate: false });
  }, [focusRequest, map]);
  return null;
}

export function TrackMap({ model, visibility, onLoopToggle, focusedLoop }: TrackMapProps) {
  const [fitRequest, setFitRequest] = useState(0);
  const initialBounds: LatLngBoundsExpression | undefined = model.bounds ?? undefined;
  const focusPositions = focusedLoop === null
    ? null
    : model.loops.find((loop) => loop.loopId === focusedLoop.loopId)?.positions ?? null;
  return (
    <div className="track-map-frame">
      <MapContainer className="track-map" bounds={initialBounds} center={[0, 0]} zoom={2} maxZoom={MAX_MAP_ZOOM} zoomControl attributionControl zoomAnimation={false} fadeAnimation={false} preferCanvas>
        <TileLayer attribution='&copy; участники <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={MAX_MAP_ZOOM} maxNativeZoom={19} updateWhenZooming keepBuffer={4} />
        <ScaleControl imperial={false} />
        <MapController bounds={model.bounds} fitRequest={fitRequest} focusPositions={focusPositions} focusRequest={focusedLoop?.request ?? 0} />
        {(["original", "simplified", "result"] as const).map((variant) =>
          visibility[variant] ? model.tracks[variant].map((line) => (
            <Polyline key={`${variant}:${line.segmentId}`} positions={line.positions} pathOptions={TRACK_STYLES[variant]} interactive={false} />
          )) : null,
        )}
        {visibility.loops ? model.loops.map((loop) => (
          <Polyline
            key={loop.loopId}
            positions={loop.positions}
            pathOptions={{ className: "loop-map-path", color: loop.selected ? "#a9362d" : "#e96c3c", weight: loop.selected ? 7 : 5, opacity: 0.95 }}
            eventHandlers={{ click: () => onLoopToggle(loop.loopId) }}
          >
            <Tooltip
              permanent
              direction="center"
              opacity={1}
              className={`loop-map-label${loop.selected ? " is-selected" : ""}`}
            >
              {loop.label.replace(/^Петля\s+/i, "")}
            </Tooltip>
          </Polyline>
        )) : null}
      </MapContainer>
      <button className="fit-route-button" type="button" onClick={() => setFitRequest((value) => value + 1)}>Показать весь трек</button>
    </div>
  );
}
