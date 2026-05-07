import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

loadDotEnv();

const PORT = Number(process.env.CITYBOX_API_PORT || 8787);
const BAIDU_BASE_URL = "https://api.map.baidu.com/agent_plan/v1";
const BAIDU_WEB_BASE_URL = "https://api.map.baidu.com";

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host}`);

    if (req.method === "GET" && url.pathname === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        baiduAgentPlan: Boolean(process.env.BAIDU_MAP_AUTH_TOKEN),
        baiduWebService: Boolean(getWebServiceAk()),
      });
    }

    if (!url.pathname.startsWith("/api/")) {
      return sendJson(res, 404, { error: "Not found" });
    }

    if (req.method === "GET" && url.pathname === "/api/geocode") {
      const address = required(url, "address");
      const city = url.searchParams.get("city") || "";
      const webAk = getWebServiceAk();

      if (webAk) {
        try {
          const raw = await callBaiduWeb("/geocoding/v3/", { address, city, output: "json", ak: webAk });
          return sendJson(res, 200, normalizeWebGeocode(raw, address));
        } catch (error) {
          console.warn(`[citybox-api] Web geocode failed, fallback to Agent Plan: ${error.message}`);
        }
      }

      const raw = await callBaiduAgent("/geocoding", { address, region: city });
      return sendJson(res, 200, normalizeAgentGeocode(raw, address));
    }

    if (req.method === "GET" && url.pathname === "/api/place") {
      const keyword = required(url, "keyword");
      const city = url.searchParams.get("city") || "";
      const center = url.searchParams.get("center") || "";
      const radius = url.searchParams.get("radius") || "4000";
      const webAk = getWebServiceAk();

      if (webAk && center) {
        try {
          const raw = await callBaiduWeb("/place/v2/search", {
            query: keyword,
            location: center,
            radius,
            output: "json",
            scope: "2",
            ak: webAk,
          });
          return sendJson(res, 200, normalizeWebPlaces(raw, keyword));
        } catch (error) {
          console.warn(`[citybox-api] Web place failed, fallback to Agent Plan: ${error.message}`);
        }
      }

      const raw = await callBaiduAgent(
        "/place",
        {
          user_raw_request: keyword,
          region: city,
          center,
          sort: center ? "distance" : "relevance",
        },
      );
      return sendJson(res, 200, normalizeAgentPlaces(raw, keyword));
    }

    if (req.method === "GET" && url.pathname === "/api/route") {
      const origin = required(url, "origin");
      const destination = required(url, "destination");
      const mode = url.searchParams.get("mode") || "步行";
      const webAk = getWebServiceAk();

      if (webAk) {
        try {
          const endpoint = getDirectionEndpoint(mode);
          const raw = await callBaiduWeb(endpoint, {
            origin,
            destination,
            coord_type: "bd09ll",
            ret_coordtype: "bd09ll",
            ak: webAk,
          });
          return sendJson(res, 200, normalizeWebRoute(raw, origin, destination));
        } catch (error) {
          console.warn(`[citybox-api] Web route failed, fallback to Agent Plan: ${error.message}`);
        }
      }

      const raw = await callBaiduAgent(
        "/direction",
        {
          user_raw_request: `请规划从${origin}到${destination}的${mode}路线`,
          location: origin,
        },
      );
      return sendJson(res, 200, normalizeAgentRoute(raw, origin, destination));
    }

    if (req.method === "GET" && url.pathname === "/api/weather") {
      const city = required(url, "city");
      const raw = await callBaiduAgent("/weather", { region: city });
      return sendJson(res, 200, normalizeWeather(raw, city));
    }

    return sendJson(res, 404, { error: "Unknown API endpoint" });
  } catch (error) {
    return sendJson(res, 500, { error: error instanceof Error ? error.message : "Unknown server error" });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[citybox-api] listening on http://127.0.0.1:${PORT}`);
});

function getWebServiceAk() {
  return process.env.BAIDU_WEB_SERVICE_AK || process.env.BAIDU_MAP_AK || process.env.VITE_BAIDU_MAP_AK || "";
}

function getAgentToken() {
  const token = process.env.BAIDU_MAP_AUTH_TOKEN;
  if (!token) throw new Error("Missing BAIDU_MAP_AUTH_TOKEN");
  return token;
}

async function callBaiduAgent(path, params) {
  const url = new URL(`${BAIDU_BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${getAgentToken()}` },
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { text };
  }

  if (!response.ok) {
    throw new Error(`Baidu Agent Plan ${response.status}: ${text.slice(0, 240)}`);
  }

  return json;
}

async function callBaiduWeb(path, params) {
  const url = new URL(`${BAIDU_WEB_BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url);
  const text = await response.text();
  const json = JSON.parse(text);

  if (!response.ok || Number(json.status) !== 0) {
    throw new Error(`Baidu Web API ${response.status}/${json.status}: ${json.message || json.msg || text.slice(0, 240)}`);
  }

  return json;
}

function normalizeWebGeocode(raw, fallbackName) {
  const location = raw.result?.location;
  if (!location || typeof location.lat !== "number" || typeof location.lng !== "number") {
    throw new Error("Baidu geocoding response has no location");
  }

  return {
    name: fallbackName,
    address: raw.result?.formatted_address || fallbackName,
    location: { lat: location.lat, lng: location.lng },
  };
}

function normalizeAgentGeocode(raw, fallbackName) {
  const location = findLocation(raw);
  if (!location) throw new Error("Baidu geocoding response has no location");

  return {
    name: getFirstString(raw, ["name", "title", "address"]) || fallbackName,
    address: getFirstString(raw, ["formatted_address", "address"]) || fallbackName,
    location,
  };
}

function normalizeWebPlaces(raw, keyword) {
  const list = Array.isArray(raw.results) ? raw.results : [];
  return list
    .map((item, index) => {
      const location = item.location;
      if (!location || typeof location.lat !== "number" || typeof location.lng !== "number") return null;

      return {
        id: String(item.uid || `baidu-place-${Date.now()}-${index}`),
        name: String(item.name || `${keyword} ${index + 1}`),
        address: String(item.address || item.province || item.city || "地址待补充"),
        location: { lat: location.lat, lng: location.lng },
        type: inferPlaceType(`${keyword} ${item.name || ""} ${item.tag || ""}`),
        clue: buildClue(keyword, item.name),
        reason: buildReason(item),
        estimatedStayMinutes: inferStayMinutes(`${keyword} ${item.tag || ""}`),
      };
    })
    .filter(Boolean)
    .slice(0, 10);
}

function normalizeAgentPlaces(raw, keyword) {
  const list = findPlaceArray(raw);
  return list
    .map((item, index) => {
      const location = findLocation(item);
      if (!location) return null;

      return {
        id: String(item.uid || item.id || `baidu-place-${Date.now()}-${index}`),
        name: String(item.name || item.title || `${keyword} ${index + 1}`),
        address: String(item.address || item.formatted_address || item.area || "地址待补充"),
        location,
        type: inferPlaceType(`${keyword} ${item.name || ""} ${item.type || ""}`),
        clue: String(item.description || item.clue || `一个和「${keyword}」有关的真实地点`),
        reason: String(item.reason || item.description || "来自百度 Agent Plan 的真实地点检索结果。"),
        estimatedStayMinutes: inferStayMinutes(keyword),
      };
    })
    .filter(Boolean)
    .slice(0, 10);
}

function normalizeWebRoute(raw, origin, destination) {
  const route = raw.result?.routes?.[0];
  if (!route) throw new Error("Baidu direction response has no route");

  const steps = Array.isArray(route.steps) ? route.steps : [];
  const path = steps.flatMap((step) => parseBaiduPath(step.path)).filter(isValidPoint);
  const fallbackPath = [parsePoint(origin), parsePoint(destination)];

  return {
    distanceMeters: Math.round(Number(route.distance || 0)),
    durationMinutes: Math.max(5, Math.round(Number(route.duration || 0) / 60)),
    path: path.length >= 2 ? dedupePath(path) : fallbackPath,
  };
}

function normalizeAgentRoute(raw, origin, destination) {
  const originPoint = parsePoint(origin);
  const destinationPoint = parsePoint(destination);
  const distance = Number(getFirstNumber(raw, ["distance", "total_distance"]) || haversine(originPoint, destinationPoint));
  const durationSeconds = getFirstNumber(raw, ["duration", "total_duration"]);
  const path = findPath(raw) || [originPoint, destinationPoint];

  return {
    distanceMeters: Math.round(distance),
    durationMinutes: Math.max(5, Math.round(Number(durationSeconds || distance / 80) / 60)),
    path,
  };
}

function normalizeWeather(raw, city) {
  const text = getFirstString(raw, ["weather", "text", "condition", "phenomenon"]) || "天气信息已获取";
  const temperature =
    getFirstString(raw, ["temperature", "temp", "temperature_text"]) ||
    `${getFirstNumber(raw, ["low", "min_temp"]) ?? ""}-${getFirstNumber(raw, ["high", "max_temp"]) ?? ""}°C`;

  return {
    city,
    text,
    temperature,
    wind: getFirstString(raw, ["wind", "wind_direction", "wind_power"]),
  };
}

function findPlaceArray(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];

  for (const key of ["pois", "places", "results", "list", "items"]) {
    if (Array.isArray(value[key])) return value[key];
  }

  for (const child of Object.values(value)) {
    const found = findPlaceArray(child);
    if (found.length) return found;
  }

  return [];
}

function findLocation(value) {
  if (!value || typeof value !== "object") return null;
  if (typeof value.lat === "number" && typeof value.lng === "number") return { lat: value.lat, lng: value.lng };
  if (typeof value.latitude === "number" && typeof value.longitude === "number") {
    return { lat: value.latitude, lng: value.longitude };
  }
  if (typeof value.location === "string") return parsePoint(value.location);
  if (value.location && typeof value.location === "object") return findLocation(value.location);
  if (value.point && typeof value.point === "object") return findLocation(value.point);

  for (const child of Object.values(value)) {
    const found = findLocation(child);
    if (found) return found;
  }
  return null;
}

function findPath(value) {
  if (Array.isArray(value)) {
    const points = value.map((item) => (typeof item === "string" ? parsePoint(item) : findLocation(item))).filter(Boolean);
    return points.length >= 2 ? points : null;
  }
  if (!value || typeof value !== "object") return null;

  for (const key of ["path", "polyline", "points", "steps"]) {
    const found = findPath(value[key]);
    if (found) return found;
  }

  for (const child of Object.values(value)) {
    const found = findPath(child);
    if (found) return found;
  }
  return null;
}

function getFirstString(value, keys) {
  const found = findByKeys(value, keys);
  return found === undefined ? "" : String(found);
}

function getFirstNumber(value, keys) {
  const found = findByKeys(value, keys);
  if (typeof found === "number") return found;
  if (typeof found === "string" && !Number.isNaN(Number(found))) return Number(found);
  return undefined;
}

function findByKeys(value, keys) {
  if (!value || typeof value !== "object") return undefined;
  for (const key of keys) {
    if (value[key] !== undefined) return value[key];
  }
  for (const child of Object.values(value)) {
    const found = findByKeys(child, keys);
    if (found !== undefined) return found;
  }
  return undefined;
}

function parsePoint(value) {
  const [lat, lng] = String(value).split(",").map(Number);
  return { lat, lng };
}

function parseBaiduPath(path) {
  if (!path || typeof path !== "string") return [];

  return path
    .split(";")
    .map((pair) => {
      const [lng, lat] = pair.split(",").map(Number);
      return { lat, lng };
    })
    .filter(isValidPoint);
}

function isValidPoint(point) {
  return Number.isFinite(point?.lat) && Number.isFinite(point?.lng);
}

function dedupePath(path) {
  const result = [];
  for (const point of path) {
    const previous = result.at(-1);
    if (!previous || previous.lat !== point.lat || previous.lng !== point.lng) {
      result.push(point);
    }
  }
  return result;
}

function getDirectionEndpoint(mode) {
  if (mode === "骑行") return "/directionlite/v1/riding";
  if (mode === "驾车") return "/directionlite/v1/driving";
  if (mode === "公交") return "/directionlite/v1/transit";
  return "/directionlite/v1/walking";
}

function required(url, key) {
  const value = url.searchParams.get(key);
  if (!value) throw new Error(`Missing required query: ${key}`);
  return value;
}

function inferPlaceType(text) {
  if (/咖啡/.test(text)) return "cafe";
  if (/公园|河|湖|散步/.test(text)) return "park";
  if (/书|阅读|图书/.test(text)) return "bookstore";
  if (/馆|展|艺术/.test(text)) return "museum";
  if (/餐|小吃|美食|饭/.test(text)) return "restaurant";
  if (/商圈|商场|购物/.test(text)) return "shopping";
  if (/街|巷|路/.test(text)) return "street";
  return "scenic";
}

function inferStayMinutes(text) {
  if (/公园|博物|艺术|展/.test(text)) return 45;
  if (/餐|美食|咖啡/.test(text)) return 35;
  return 30;
}

function buildClue(keyword, name) {
  if (/书店|图书|学习/.test(keyword)) return `一家真实可达的阅读地点：${name || "等你揭晓"}`;
  if (/咖啡/.test(keyword)) return `一处可以坐下来观察城市的咖啡地点：${name || "等你揭晓"}`;
  if (/公园|散步|河边/.test(keyword)) return `一个适合散步和放空的真实地点：${name || "等你揭晓"}`;
  if (/美食|餐厅|小吃/.test(keyword)) return `一个可以补充能量的真实地点：${name || "等你揭晓"}`;
  if (/景点|拍照|街区/.test(keyword)) return `一个适合拍照打卡的真实地点：${name || "等你揭晓"}`;
  return `一个来自百度地点检索的真实地点：${name || "等你揭晓"}`;
}

function buildReason(item) {
  const details = [];
  if (item.tag) details.push(`类型：${item.tag}`);
  if (item.detail_info?.overall_rating) details.push(`评分：${item.detail_info.overall_rating}`);
  if (item.detail_info?.comment_num) details.push(`评论：${item.detail_info.comment_num}条`);
  if (item.detail_info?.distance) details.push(`距离约${item.detail_info.distance}米`);

  return details.length
    ? `来自百度地点检索的真实 POI，${details.join("，")}。`
    : "来自百度地点检索的真实 POI。";
}

function haversine(a, b) {
  const radius = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(JSON.stringify(payload));
}

function loadDotEnv() {
  const envFile = resolve(process.cwd(), ".env");
  if (!existsSync(envFile)) return;

  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;

    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!process.env[key]) process.env[key] = value;
  }
}
