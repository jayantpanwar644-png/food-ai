import React from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer } from "react-leaflet";

export interface MapMarkerPoint {
  id: string | number;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  type: "donor" | "ngo";
}

interface DonationsOverviewMapProps {
  points: MapMarkerPoint[];
  routeLine?: [[number, number], [number, number]];
  height?: string;
}

const createMarkerIcon = (type: "donor" | "ngo") =>
  L.divIcon({
    className: "fb-map-marker",
    html:
      type === "donor"
        ? `<div style="width:26px;height:26px;border-radius:999px;background:#1B4332;border:3px solid #FAF8F3;box-shadow:0 3px 10px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;">D</div>`
        : `<div style="width:26px;height:26px;border-radius:999px;background:#D96B27;border:3px solid #FAF8F3;box-shadow:0 3px 10px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;">N</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });

export const DonationsOverviewMap: React.FC<DonationsOverviewMapProps> = ({
  points,
  routeLine,
  height = "340px",
}) => {
  const validPoints = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  const center: [number, number] =
    validPoints.length > 0 ? [validPoints[0].lat, validPoints[0].lng] : [28.6139, 77.209];

  return (
    <div className="overflow-hidden rounded-2xl border border-white/15" style={{ height }}>
      <MapContainer center={center} zoom={11} style={{ height: "100%", width: "100%" }} scrollWheelZoom={false}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {validPoints.map((pt) => (
          <Marker key={`${pt.type}-${pt.id}`} position={[pt.lat, pt.lng]} icon={createMarkerIcon(pt.type)}>
            <Popup>
              <div className="text-xs">
                <p className="font-semibold text-forest-700">{pt.title}</p>
                {pt.subtitle && <p className="mt-0.5 text-stone-600">{pt.subtitle}</p>}
                <p className="mt-1 font-mono text-[10px] text-stone-500">
                  {pt.type === "donor" ? "Donor Pickup" : "NGO Location"} ({pt.lat.toFixed(3)}, {pt.lng.toFixed(3)})
                </p>
              </div>
            </Popup>
          </Marker>
        ))}
        {routeLine && (
          <Polyline
            positions={routeLine}
            pathOptions={{ color: "#D96B27", weight: 3, dashArray: "6 6" }}
          />
        )}
      </MapContainer>
    </div>
  );
};
