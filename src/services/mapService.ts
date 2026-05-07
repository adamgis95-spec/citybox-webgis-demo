import { mockPois, mockStartPlace } from "../data/mockPois";
import type { LatLng, Place, PoiSearchOptions, RouteLeg, TravelMode, WeatherInfo } from "../types";

declare global {
  interface Window {
    BMapGL?: any;
    __cityboxBMapLoading?: Promise<void>;
  }
}

let activeCity = "北京";

const modeSpeedKmh: Record<TravelMode, number> = {
  步行: 4.5,
  骑行: 12,
  公交: 18,
  驾车: 28,
};

const cityCenters: Record<string, LatLng> = {
  北京: { lat: 39.904179, lng: 116.407387 },
  上海: { lat: 31.230416, lng: 121.473701 },
  广州: { lat: 23.12911, lng: 113.264385 },
  深圳: { lat: 22.543099, lng: 114.057868 },
  珠海: { lat: 22.271644, lng: 113.576726 },
  杭州: { lat: 30.274084, lng: 120.15507 },
  成都: { lat: 30.572815, lng: 104.066801 },
  南京: { lat: 32.060255, lng: 118.796877 },
  武汉: { lat: 30.592849, lng: 114.305539 },
  西安: { lat: 34.341568, lng: 108.940174 },
  苏州: { lat: 31.298886, lng: 120.585316 },
  重庆: { lat: 29.563761, lng: 106.550464 },
  天津: { lat: 39.0851, lng: 117.19937 },
};

const typeLabels = {
  cafe: "咖啡馆",
  park: "城市公园",
  bookstore: "独立书店",
  museum: "小型展馆",
  restaurant: "风味餐厅",
  library: "阅读空间",
  gallery: "艺术空间",
  scenic: "拍照地标",
  shopping: "夜间商圈",
  street: "散步街区",
  river: "河畔步道",
} as const;

const knownAddressPlaces: Place[] = [
  {
    id: "start-bnu-zhuhai",
    name: "北京师范大学珠海校区",
    address: "广东省珠海市香洲区唐家湾金凤路18号",
    location: { lat: 22.34894, lng: 113.54394 },
    type: "library",
    clue: "从山海之间的校园出发，抽取今天的珠海盲盒",
    reason: "这里靠近唐家湾和会同古村，适合生成珠海北部的轻量探索路线。",
    estimatedStayMinutes: 0,
  },
];

export async function geocodeAddress(address: string, city: string): Promise<Place> {
  activeCity = city || activeCity;
  const browserGeocode = await geocodeWithBaiduJs(address, city);
  if (browserGeocode) return browserGeocode;

  const real = await fetchJson<Pick<Place, "name" | "address" | "location">>(
    `/api/geocode?address=${encodeURIComponent(address)}&city=${encodeURIComponent(city)}`,
  );
  if (real?.location) {
    return {
      id: "start",
      name: address || real.name,
      address: real.address || address,
      location: real.location,
      type: "library",
      clue: `从${address || real.name}开始抽取今天的城市盲盒`,
      reason: "来自百度 Agent Plan 的真实地理编码结果。",
      estimatedStayMinutes: 0,
    };
  }

  const normalized = `${city}${address}`.toLowerCase();
  const knownHit = knownAddressPlaces.find((place) => normalized.includes(place.name.toLowerCase()));
  const isBeijing = city.includes("北京");
  const hit = isBeijing
    ? [mockStartPlace, ...mockPois].find((poi) => normalized.includes(poi.name.toLowerCase())) ??
      mockPois.find((poi) => normalized.includes(poi.address.toLowerCase()))
    : undefined;
  const fallbackCenter = offsetPoint(getCityCenter(city), address || city, 0.012);
  const fallback = knownHit ?? hit ?? {
    ...mockStartPlace,
    name: address || `${city}市中心`,
    address: `${city}${address || "市中心"}`,
    location: fallbackCenter,
  };

  return {
    ...fallback,
    id: "start",
    name: address || fallback.name,
    clue: `从${address || fallback.name}开始抽取今天的城市盲盒`,
    reason: "已使用 mock 地理编码定位。接入真实 API 后，这里会替换为百度地图地理编码结果。",
    estimatedStayMinutes: 0,
  };
}

export async function searchPOI(options: PoiSearchOptions): Promise<Place[]> {
  activeCity = options.city || activeCity;
  const browserPois = await searchPoiWithBaiduJs(options);
  if (browserPois.length) return browserPois;

  const center = `${options.center.lat.toFixed(6)},${options.center.lng.toFixed(6)}`;
  const real = await fetchJson<Place[]>(
    `/api/place?keyword=${encodeURIComponent(options.keyword)}&city=${encodeURIComponent(options.city || "")}&center=${encodeURIComponent(center)}&radius=${options.radius}`,
  );
  if (real?.length) return real;

  const keyword = options.keyword.toLowerCase();
  const pool = getMockPoisForCity(options.city || "北京", options.center);
  const candidates = pool
    .filter((poi) => {
      const bag = `${poi.name}${poi.address}${poi.type}${poi.clue}`.toLowerCase();
      return bag.includes(keyword) || mapKeywordToTypes(options.keyword).includes(poi.type);
    })
    .map((poi) => ({ poi, distance: distanceMeters(options.center, poi.location) }))
    .filter((item) => item.distance <= Math.max(options.radius, 2500))
    .sort((a, b) => a.distance - b.distance)
    .map((item) => item.poi);

  return candidates.length ? candidates : pool.slice(0, 5);
}

export async function planRoute(origin: LatLng, destination: LatLng, mode: TravelMode): Promise<RouteLeg> {
  const browserRoute = await planRouteWithBaiduJs(origin, destination, mode);
  if (browserRoute) return browserRoute;

  const real = await fetchJson<Pick<RouteLeg, "distanceMeters" | "durationMinutes" | "path">>(
    `/api/route?origin=${encodeURIComponent(formatPoint(origin))}&destination=${encodeURIComponent(formatPoint(destination))}&mode=${encodeURIComponent(mode)}`,
  );
  if (real?.path?.length) {
    return {
      from: origin,
      to: destination,
      distanceMeters: real.distanceMeters,
      durationMinutes: real.durationMinutes,
      path: real.path,
    };
  }

  const distance = distanceMeters(origin, destination);
  const minutes = Math.max(5, Math.round((distance / 1000 / modeSpeedKmh[mode]) * 60));
  const mid: LatLng = {
    lat: (origin.lat + destination.lat) / 2 + 0.002 * Math.sin(distance),
    lng: (origin.lng + destination.lng) / 2 + 0.002 * Math.cos(distance),
  };

  return {
    from: origin,
    to: destination,
    distanceMeters: Math.round(distance),
    durationMinutes: minutes,
    path: [origin, mid, destination],
  };
}

export async function getWeather(city: string): Promise<WeatherInfo> {
  const real = await fetchJson<WeatherInfo>(`/api/weather?city=${encodeURIComponent(city)}`);
  if (real?.text) return real;

  return {
    city,
    text: "多云，适合轻量 citywalk",
    temperature: "21-27°C",
    wind: "微风",
  };
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function formatPoint(point: LatLng) {
  return `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}

async function geocodeWithBaiduJs(address: string, city: string): Promise<Place | null> {
  const BMapGL = await ensureBaiduJs();
  if (!BMapGL?.Geocoder) return null;

  return new Promise((resolve) => {
    const geocoder = new BMapGL.Geocoder();
    geocoder.getPoint(
      address,
      (point: any) => {
        if (!point) return resolve(null);
        resolve({
          id: "start",
          name: address,
          address: `${city}${address}`,
          location: { lat: point.lat, lng: point.lng },
          type: "library",
          clue: `从${address}开始抽取今天的城市盲盒`,
          reason: "来自百度地图 JS API 的真实地理编码结果。",
          estimatedStayMinutes: 0,
        });
      },
      city,
    );
  });
}

async function searchPoiWithBaiduJs(options: PoiSearchOptions): Promise<Place[]> {
  const BMapGL = await ensureBaiduJs();
  if (!BMapGL?.LocalSearch) return [];

  return new Promise((resolve) => {
    const center = new BMapGL.Point(options.center.lng, options.center.lat);
    const search = new BMapGL.LocalSearch(options.city || activeCity, {
      onSearchComplete: (results: any) => {
        const status = typeof search.getStatus === "function" ? search.getStatus() : 0;
        if (status !== 0 || !results) return resolve([]);

        const count = typeof results.getCurrentNumPois === "function" ? results.getCurrentNumPois() : 0;
        const places: Place[] = [];
        for (let index = 0; index < count; index += 1) {
          const poi = results.getPoi(index);
          if (!poi?.point) continue;
          places.push({
            id: poi.uid || `baidu-js-poi-${Date.now()}-${index}`,
            name: poi.title || poi.name || `${options.keyword} ${index + 1}`,
            address: poi.address || "地址待补充",
            location: { lat: poi.point.lat, lng: poi.point.lng },
            type: (mapKeywordToTypes(options.keyword)[0] ?? "scenic") as Place["type"],
            clue: buildBrowserClue(options.keyword, poi.title || poi.name),
            reason: `来自百度地图 JS API 的真实 POI 搜索结果，距离出发点约 ${Math.round(
              distanceMeters(options.center, { lat: poi.point.lat, lng: poi.point.lng }),
            )} 米。`,
            estimatedStayMinutes: inferStayMinutes(options.keyword),
          });
        }
        resolve(places.slice(0, 8));
      },
    });

    search.searchNearby(options.keyword, center, options.radius);
  });
}

async function planRouteWithBaiduJs(origin: LatLng, destination: LatLng, mode: TravelMode): Promise<RouteLeg | null> {
  const BMapGL = await ensureBaiduJs();
  if (!BMapGL) return null;

  const RouteCtor =
    mode === "驾车"
      ? BMapGL.DrivingRoute
      : mode === "公交"
        ? BMapGL.TransitRoute
        : mode === "骑行"
          ? BMapGL.RidingRoute
          : BMapGL.WalkingRoute;

  if (!RouteCtor) return null;

  return new Promise((resolve) => {
    const start = new BMapGL.Point(origin.lng, origin.lat);
    const end = new BMapGL.Point(destination.lng, destination.lat);
    const route = new RouteCtor(activeCity, {
      onSearchComplete: (results: any) => {
        const status = typeof route.getStatus === "function" ? route.getStatus() : 0;
        if (status !== 0 || !results?.getPlan) return resolve(null);

        const plan = results.getPlan(0);
        const firstRoute = plan?.getRoute?.(0);
        const path = firstRoute?.getPath?.()?.map((point: any) => ({ lat: point.lat, lng: point.lng })) ?? [];
        const distance = Number(plan?.getDistance?.(false)) || Math.round(distanceMeters(origin, destination));
        const durationSeconds = Number(plan?.getDuration?.(false));

        resolve({
          from: origin,
          to: destination,
          distanceMeters: distance,
          durationMinutes: Math.max(5, Math.round((durationSeconds || distance / 80) / 60)),
          path: path.length >= 2 ? path : [origin, destination],
        });
      },
    });

    route.search(start, end);
  });
}

async function ensureBaiduJs() {
  if (window.BMapGL) return window.BMapGL;
  const ak = import.meta.env.VITE_BAIDU_MAP_AK?.trim();
  if (!ak) return null;

  if (!window.__cityboxBMapLoading) {
    window.__cityboxBMapLoading = new Promise<void>((resolve, reject) => {
      const callback = `initCityBoxServiceBMap_${Date.now()}`;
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
  }

  try {
    await window.__cityboxBMapLoading;
    return window.BMapGL ?? null;
  } catch {
    return null;
  }
}

function buildBrowserClue(keyword: string, name: string) {
  if (keyword.includes("书")) return `真实书店线索：${name}`;
  if (keyword.includes("咖啡")) return `真实咖啡线索：${name}`;
  if (keyword.includes("公园") || keyword.includes("散步")) return `真实散步线索：${name}`;
  if (keyword.includes("美食") || keyword.includes("餐")) return `真实美食线索：${name}`;
  return `来自百度真实 POI 的线索：${name}`;
}

function inferStayMinutes(keyword: string) {
  if (keyword.includes("公园") || keyword.includes("博物") || keyword.includes("艺术")) return 45;
  if (keyword.includes("美食") || keyword.includes("餐") || keyword.includes("咖啡")) return 35;
  return 30;
}

function getMockPoisForCity(city: string, center?: LatLng): Place[] {
  if (city.includes("北京")) return mockPois;

  const anchor = center ?? getCityCenter(city);
  const base = mockStartPlace.location;
  return mockPois.map((poi, index) => {
    const latOffset = poi.location.lat - base.lat;
    const lngOffset = poi.location.lng - base.lng;
    const location = {
      lat: anchor.lat + latOffset,
      lng: anchor.lng + lngOffset,
    };
    const cityName = normalizeCityName(city);
    const label = typeLabels[poi.type];

    return {
      ...poi,
      id: `${cityName || "city"}-${poi.id}`,
      name: `${cityName}${label} ${index + 1}`,
      address: `${cityName}城市探索半径内`,
      location,
      clue: localizeClue(cityName, poi.clue),
      reason: `${poi.reason} 当前为 ${cityName || "该城市"} mock POI，后续可替换为真实百度地点检索结果。`,
    };
  });
}

function getCityCenter(city: string): LatLng {
  const hit = Object.entries(cityCenters).find(([name]) => city.includes(name));
  if (hit) return hit[1];
  return offsetPoint(cityCenters.北京, city || "未知城市", 0.18);
}

function normalizeCityName(city: string) {
  return city.replace(/市$/, "").trim() || "城市";
}

function offsetPoint(center: LatLng, seed: string, scale: number): LatLng {
  let hash = 0;
  for (const char of seed) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  const latOffset = (((hash % 200) - 100) / 100) * scale;
  const lngOffset = ((((hash >> 8) % 200) - 100) / 100) * scale;
  return {
    lat: center.lat + latOffset,
    lng: center.lng + lngOffset,
  };
}

function localizeClue(city: string, clue: string) {
  if (!city) return clue;
  return clue.replace("老北京", city).replace("胡同", "街巷");
}

export function distanceMeters(a: LatLng, b: LatLng): number {
  const radius = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * radius * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function toRad(value: number): number {
  return (value * Math.PI) / 180;
}

function mapKeywordToTypes(keyword: string) {
  if (keyword.includes("书") || keyword.includes("学习")) return ["bookstore", "library"];
  if (keyword.includes("咖啡")) return ["cafe"];
  if (keyword.includes("公园") || keyword.includes("散步")) return ["park", "river"];
  if (keyword.includes("艺术") || keyword.includes("博物")) return ["gallery", "museum"];
  if (keyword.includes("餐") || keyword.includes("小吃") || keyword.includes("美食")) return ["restaurant", "cafe"];
  if (keyword.includes("拍照") || keyword.includes("景点")) return ["scenic", "street", "park"];
  if (keyword.includes("夜")) return ["street", "shopping", "scenic"];
  return [];
}
