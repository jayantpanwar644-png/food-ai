import React, { useEffect, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { MapPin, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

interface LocationPickerMapProps {
  latitude: number;
  longitude: number;
  onChange: (lat: number, lng: number, label?: string) => void;
  height?: string;
}

const pinIcon = L.divIcon({
  className: "custom-fb-pin",
  html: `<div style="width:28px;height:28px;border-radius:999px;background:#1B4332;border:3px solid #FAF8F3;box-shadow:0 4px 12px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:999px;background:#D96B27;"></div></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const MapCenterUpdater: React.FC<{ lat: number; lng: number }> = ({ lat, lng }) => {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], map.getZoom(), { animate: true });
  }, [lat, lng, map]);
  return null;
};

const ClickHandler: React.FC<{ onPick: (lat: number, lng: number) => void }> = ({ onPick }) => {
  useMapEvents({
    click(e) {
      onPick(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
};

export const LocationPickerMap: React.FC<LocationPickerMapProps> = ({
  latitude,
  longitude,
  onChange,
  height = "280px",
}) => {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  const handleGeocode = async () => {
    if (!query.trim()) return;
    setSearching(true);
    setSearchError("");
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query.trim())}`
      );
      const data = await resp.json();
      if (Array.isArray(data) && data.length > 0) {
        const hit = data[0];
        onChange(
          Number(parseFloat(hit.lat).toFixed(6)),
          Number(parseFloat(hit.lon).toFixed(6)),
          hit.display_name
        );
      } else {
        setSearchError("Address not found. Click directly on the map to pin coordinates.");
      }
    } catch {
      setSearchError("Geocoding service unreachable. Click on the map to pick coordinates.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-stone-500" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleGeocode();
              }
            }}
            placeholder="Search city or address (e.g., Sonipat, Haryana or Connaught Place, Delhi)"
            className="pl-9"
          />
        </div>
        <Button type="button" variant="secondary" onClick={handleGeocode} loading={searching}>
          <MapPin className="h-4 w-4" />
          Locate
        </Button>
      </div>
      {searchError && <p className="text-xs text-[#F26B27]">{searchError}</p>}

      <div className="overflow-hidden rounded-xl border border-white/15" style={{ height }}>
        <MapContainer
          center={[latitude, longitude]}
          zoom={12}
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom={false}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapCenterUpdater lat={latitude} lng={longitude} />
          <ClickHandler onPick={(lat, lng) => onChange(lat, lng)} />
          <Marker position={[latitude, longitude]} icon={pinIcon} />
        </MapContainer>
      </div>
      <p className="text-xs text-stone-400">
        Selected coordinates: <span className="font-mono font-medium text-[#F26B27]">{latitude.toFixed(5)}, {longitude.toFixed(5)}</span> — click anywhere on the map to adjust.
      </p>
    </div>
  );
};
