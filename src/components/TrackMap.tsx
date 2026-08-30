import { useEffect, useState } from "react";
import { MapContainer, Polyline, ScaleControl, TileLayer, useMap } from "react-leaflet";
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
}

const TRACK_STYLES: Record<TrackLayerVariant, { color: string; weight: number; opacity: number; dashArray?: string }> = {
  original: { color: "#617b91", weight: 3, opacity: 0.62 },
  simplified: { color: "#267965", weight: 4, opacity: 0.88 },
  result: { color: "#15937b", weight: 4, opacity: 0.9, dashArray: "9 7" },
};

function MapController({ bounds, fitRequest }: { readonly bounds: MapViewModel["bounds"]; readonly fitRequest: number }) {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    if (bounds !== null) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
  }, [bounds, fitRequest, map]);
  return null;
}

export function TrackMap({ model, visibility, onLoopToggle }: TrackMapProps) {
  const [fitRequest, setFitRequest] = useState(0);
  const initialBounds: LatLngBoundsExpression | undefined = model.bounds ?? undefined;
  return (
    <div className="track-map-frame">
      <MapContainer className="track-map" bounds={initialBounds} center={[0, 0]} zoom={2} zoomControl attributionControl preferCanvas>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <ScaleControl imperial={false} />
        <MapController bounds={model.bounds} fitRequest={fitRequest} />
        {(["original", "simplified", "result"] as const).map((variant) =>
          visibility[variant] ? model.tracks[variant].map((line) => (
            <Polyline key={`${variant}:${line.segmentId}`} positions={line.positions} pathOptions={TRACK_STYLES[variant]} interactive={false} />
          )) : null,
        )}
        {visibility.loops ? model.loops.map((loop) => (
          <Polyline
            key={loop.loopId}
            positions={loop.positions}
            pathOptions={{ color: loop.selected ? "#a9362d" : "#e96c3c", weight: loop.selected ? 7 : 5, opacity: 0.95 }}
            eventHandlers={{ click: () => onLoopToggle(loop.loopId) }}
          />
        )) : null}
      </MapContainer>
      <button className="fit-route-button" type="button" onClick={() => setFitRequest((value) => value + 1)}>Fit route</button>
    </div>
  );
}
