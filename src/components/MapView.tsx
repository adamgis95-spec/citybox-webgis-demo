import { useEffect, useMemo, useRef, useState } from "react";
import { LocateFixed, MapPinned } from "lucide-react";
import type { LatLng, Place, Quest } from "../types";

declare global {
  interface Window {
    BMapGL?: any;
    __cityboxBMapLoading?: Promise<void>;
  }
}

interface MapViewProps {
  quest: Quest | null;
  unlockedCount: number;
  selectedPlaceId: string | null;
  onSelectPlace: (place: Place | null) => void;
}

const defaultCenter = { lat: 39.961953, lng: 116.365702 };

export function MapView({ quest, unlockedCount, selectedPlaceId, onSelectPlace }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const [useBaiduMap, setUseBaiduMap] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const ak = import.meta.env.VITE_BAIDU_MAP_AK;
  const places = quest?.places ?? [];
  const visiblePlaces = places.slice(0, unlockedCount);
  const center = quest?.start.location ?? defaultCenter;

  useEffect(() => {
    if (!ak || !containerRef.current) {
      setUseBaiduMap(false);
      return;
    }

    loadBaiduMap(ak)
      .then(() => {
        if (!containerRef.current || !window.BMapGL) return;
        const map = new window.BMapGL.Map(containerRef.current);
        const point = new window.BMapGL.Point(center.lng, center.lat);
        map.centerAndZoom(point, 14);
        map.enableScrollWheelZoom(true);
        mapRef.current = map;
        setUseBaiduMap(true);
        setMapReady(true);
      })
      .catch(() => {
        setUseBaiduMap(false);
      });
  }, [ak]);

  useEffect(() => {
    if (!useBaiduMap || !mapReady || !window.BMapGL || !mapRef.current || !quest) return;
    const map = mapRef.current;
    map.clearOverlays();

    addBaiduMarker(map, quest.start, "起", false, () => onSelectPlace(quest.start));
    places.forEach((place, index) => {
      addBaiduMarker(map, place, index < unlockedCount ? `${index + 1}` : "?", index >= unlockedCount, () =>
        onSelectPlace(index < unlockedCount ? place : null),
      );
    });

    quest.routeLegs.slice(0, Math.max(0, unlockedCount)).forEach((leg) => {
      const polyline = new window.BMapGL.Polyline(
        leg.path.map((point) => new window.BMapGL.Point(point.lng, point.lat)),
        { strokeColor: "#ff6b4a", strokeWeight: 5, strokeOpacity: 0.9 },
      );
      map.addOverlay(polyline);
    });

    const viewport = [quest.start.location, ...places.map((place) => place.location)].map(
      (point) => new window.BMapGL.Point(point.lng, point.lat),
    );
    map.setViewport(viewport);
  }, [quest, unlockedCount, useBaiduMap, mapReady, places, onSelectPlace]);

  const projected = useMemo(() => {
    const all = [center, ...places.map((place) => place.location)];
    return buildProjection(all);
  }, [center, places]);

  const selectedPlace = places.find((place) => place.id === selectedPlaceId) ?? null;

  return (
    <section className="map-section">
      <div className="map-toolbar">
        <div>
          <p className="eyebrow">Live Map</p>
          <h2>{useBaiduMap ? "百度地图模式" : "Mock 地图模式"}</h2>
        </div>
        <span className="map-status">
          <LocateFixed size={16} />
          {quest ? `${visiblePlaces.length}/3 已解锁` : "等待生成"}
        </span>
      </div>

      <div className="map-canvas">
        {ak && <div className="baidu-map-layer" ref={containerRef} />}
        {!useBaiduMap && (
          <MockMap
            quest={quest}
            unlockedCount={unlockedCount}
            projected={projected}
            onSelectPlace={onSelectPlace}
          />
        )}
        {selectedPlace && (
          <div className="map-popover">
            <strong>{selectedPlace.name}</strong>
            <span>{selectedPlace.address}</span>
            <p>{selectedPlace.reason}</p>
          </div>
        )}
      </div>
    </section>
  );
}

interface MockMapProps {
  quest: Quest | null;
  unlockedCount: number;
  projected: (point: LatLng) => { x: number; y: number };
  onSelectPlace: (place: Place | null) => void;
}

function MockMap({ quest, unlockedCount, projected, onSelectPlace }: MockMapProps) {
  if (!quest) {
    return (
      <div className="mock-map empty-map">
        <MapPinned size={42} />
        <p>生成路线后，这里会显示起点、盲盒地点和已解锁路线。</p>
      </div>
    );
  }

  const points = [quest.start, ...quest.places];
  const routePoints = [quest.start.location, ...quest.places.slice(0, unlockedCount).map((place) => place.location)];
  const polyline = routePoints.map((point) => {
    const pos = projected(point);
    return `${pos.x},${pos.y}`;
  });

  return (
    <div className="mock-map">
      <svg className="mock-route" viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse">
            <path d="M 12 0 L 0 0 0 12" fill="none" stroke="rgba(53, 70, 86, 0.08)" strokeWidth="0.45" />
          </pattern>
        </defs>
        <rect width="100" height="100" fill="url(#grid)" />
        {polyline.length > 1 && <polyline points={polyline.join(" ")} fill="none" stroke="#ff6b4a" strokeWidth="1.2" />}
      </svg>
      {points.map((place, index) => {
        const locked = index > unlockedCount;
        const pos = projected(place.location);
        return (
          <button
            className={`mock-marker ${index === 0 ? "start" : ""} ${locked ? "locked" : ""}`}
            key={place.id}
            style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
            type="button"
            onClick={() => onSelectPlace(locked ? null : place)}
            title={locked ? "未解锁地点" : place.name}
          >
            {index === 0 ? "起" : locked ? "?" : index}
          </button>
        );
      })}
    </div>
  );
}

function buildProjection(points: LatLng[]) {
  const lats = points.map((point) => point.lat);
  const lngs = points.map((point) => point.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const latSpan = Math.max(maxLat - minLat, 0.01);
  const lngSpan = Math.max(maxLng - minLng, 0.01);

  return (point: LatLng) => ({
    x: 12 + ((point.lng - minLng) / lngSpan) * 76,
    y: 88 - ((point.lat - minLat) / latSpan) * 76,
  });
}

function loadBaiduMap(ak: string) {
  if (window.BMapGL) return Promise.resolve();
  if (window.__cityboxBMapLoading) return window.__cityboxBMapLoading;

  window.__cityboxBMapLoading = new Promise<void>((resolve, reject) => {
    const callback = `initCityBoxBMap_${Date.now()}`;
    (window as any)[callback] = () => {
      delete (window as any)[callback];
      resolve();
    };
    const script = document.createElement("script");
    script.src = `https://api.map.baidu.com/api?v=1.0&type=webgl&ak=${ak}&callback=${callback}`;
    script.async = true;
    script.onerror = () => reject(new Error("Baidu Map JS API load failed"));
    document.head.appendChild(script);
  });

  return window.__cityboxBMapLoading;
}

function addBaiduMarker(map: any, place: Place, label: string, locked: boolean, onClick: () => void) {
  const point = new window.BMapGL.Point(place.location.lng, place.location.lat);
  const marker = new window.BMapGL.Marker(point);
  const text = new window.BMapGL.Label(label, {
    position: point,
    offset: new window.BMapGL.Size(-10, -36),
  });
  text.setStyle({
    color: locked ? "#5b6472" : "#ffffff",
    background: locked ? "rgba(255,255,255,0.75)" : "#ff6b4a",
    border: "0",
    borderRadius: "999px",
    padding: "4px 8px",
    fontWeight: "800",
  });
  marker.addEventListener("click", onClick);
  map.addOverlay(marker);
  map.addOverlay(text);
}
