import { mockPois } from "../data/mockPois";
import { geocodeAddress, getWeather, planRoute, searchPOI, distanceMeters } from "./mapService";
import type { Mood, Place, PlaceType, Quest, QuestFormValues } from "../types";

const moodTypes: Record<Mood, PlaceType[]> = {
  安静: ["bookstore", "cafe", "park"],
  文艺: ["bookstore", "gallery", "cafe", "museum"],
  放松: ["park", "river", "cafe"],
  拍照: ["scenic", "street", "park", "shopping"],
  美食: ["restaurant", "cafe"],
  学习: ["library", "bookstore", "cafe"],
  夜景: ["shopping", "park", "scenic", "street"],
  随机: ["bookstore", "cafe", "park", "museum", "restaurant", "street", "library", "scenic"],
};

const themes: Record<Mood, string[]> = {
  安静: ["安静但不无聊的下午", "适合发呆的一小时"],
  文艺: ["把城市翻成一本小书", "文艺雷达轻轻响了一下"],
  放松: ["今天只负责慢下来", "把风和树影收进口袋"],
  拍照: ["三张照片认识一座城", "今日城市封面计划"],
  美食: ["用小吃给城市做标点", "边走边吃的快乐半径"],
  学习: ["低噪音知识补给路线", "学习脑也需要散步"],
  夜景: ["天色暗下来以后再出发", "城市灯光随机播放"],
  随机: ["随机发现城市角落", "低预算 citywalk"],
};

const modeRadiusFactor = {
  步行: 1,
  骑行: 1.8,
  公交: 2.4,
  驾车: 3.2,
} satisfies Record<QuestFormValues["travelMode"], number>;

const timeProfiles = {
  "1小时": { targetMinutes: 60, maxMinutes: 75, baseRadius: 1400, maxCandidates: 14 },
  "2小时": { targetMinutes: 120, maxMinutes: 145, baseRadius: 3000, maxCandidates: 18 },
  半天: { targetMinutes: 240, maxMinutes: 285, baseRadius: 6500, maxCandidates: 24 },
} satisfies Record<QuestFormValues["timeBudget"], { targetMinutes: number; maxMinutes: number; baseRadius: number; maxCandidates: number }>;

export async function generateQuest(values: QuestFormValues): Promise<Quest> {
  const start = await geocodeAddress(values.startAddress, values.city);
  const weather = await getWeather(values.city);
  const selectedTypes = moodTypes[values.mood];
  const profile = timeProfiles[values.timeBudget];
  const radius = Math.round(profile.baseRadius * modeRadiusFactor[values.travelMode]);

  const searched = (
    await Promise.all(
      selectedTypes.map((type) =>
        searchPOI({
          keyword: keywordForType(type, values),
          center: start.location,
          radius,
          city: values.city,
        }),
      ),
    )
  ).flat();

  const candidates = prepareCandidates(uniquePlaces(searched), selectedTypes, start.location, radius, values, profile.maxCandidates);
  const selected = selectPlaceCombo(candidates, selectedTypes, start.location, values, profile);
  const places = selected.length === 3 ? selected : pickFallbackPlaces(candidates, selectedTypes, start.location, radius);
  const routeLegs = await buildRouteLegs(start.location, places, values.travelMode);

  const totalDistanceMeters = routeLegs.reduce((sum, leg) => sum + leg.distanceMeters, 0);
  const travelMinutes = routeLegs.reduce((sum, leg) => sum + leg.durationMinutes, 0);
  const stayMinutes = places.reduce((sum, place) => sum + place.estimatedStayMinutes, 0);
  const theme = pick(themes[values.mood]);
  const totalDurationMinutes = Math.min(travelMinutes + stayMinutes, profile.maxMinutes);
  const story = buildStory(theme, values, places, weather.text);

  return {
    id: `quest-${Date.now()}`,
    theme,
    start,
    places,
    routeLegs,
    totalDistanceMeters,
    totalDurationMinutes,
    weather,
    story,
    copyText: buildCopyText(theme, values, places, totalDistanceMeters, totalDurationMinutes, story),
  };
}

function prepareCandidates(
  candidates: Place[],
  types: PlaceType[],
  start: { lat: number; lng: number },
  radius: number,
  values: QuestFormValues,
  limit: number,
) {
  const filtered = candidates
    .filter((poi) => types.includes(poi.type))
    .filter((poi) => distanceMeters(start, poi.location) <= radius * 1.25)
    .map((poi) => ({
      poi: adjustStayMinutes(poi, values),
      score: scoreSinglePlace(poi, start, values, radius),
    }))
    .sort((a, b) => b.score - a.score)
    .map((item) => item.poi);

  return filtered.slice(0, limit);
}

function pickFallbackPlaces(candidates: Place[], types: PlaceType[], start: { lat: number; lng: number }, radius: number) {
  const filtered = candidates
    .filter((poi) => types.includes(poi.type))
    .filter((poi) => distanceMeters(start, poi.location) <= radius * 1.4)
    .sort((a, b) => distanceMeters(start, a.location) - distanceMeters(start, b.location));
  const result: Place[] = [];

  for (const type of types) {
    const hit = filtered.find((poi) => poi.type === type && !result.some((item) => item.id === poi.id));
    if (hit) result.push(hit);
    if (result.length === 3) break;
  }

  for (const poi of filtered) {
    if (!result.some((item) => item.id === poi.id)) result.push(poi);
    if (result.length === 3) break;
  }

  for (const poi of mockPois) {
    if (!result.some((item) => item.id === poi.id)) result.push(poi);
    if (result.length === 3) break;
  }

  return result.slice(0, 3);
}

function selectPlaceCombo(
  candidates: Place[],
  types: PlaceType[],
  start: { lat: number; lng: number },
  values: QuestFormValues,
  profile: (typeof timeProfiles)[QuestFormValues["timeBudget"]],
) {
  if (candidates.length < 3) return [];

  let best: { places: Place[]; score: number } | null = null;
  const pool = candidates.slice(0, profile.maxCandidates);

  for (let a = 0; a < pool.length; a += 1) {
    for (let b = 0; b < pool.length; b += 1) {
      for (let c = 0; c < pool.length; c += 1) {
        if (a === b || a === c || b === c) continue;
        const places = [pool[a], pool[b], pool[c]];
        const score = scoreCombo(places, types, start, values, profile);
        if (!best || score > best.score) best = { places, score };
      }
    }
  }

  return best?.places ?? [];
}

function scoreCombo(
  places: Place[],
  preferredTypes: PlaceType[],
  start: { lat: number; lng: number },
  values: QuestFormValues,
  profile: (typeof timeProfiles)[QuestFormValues["timeBudget"]],
) {
  const routeDistance =
    distanceMeters(start, places[0].location) +
    distanceMeters(places[0].location, places[1].location) +
    distanceMeters(places[1].location, places[2].location);
  const farthest = Math.max(...places.map((place) => distanceMeters(start, place.location)));
  const directToEnd = distanceMeters(start, places[2].location);
  const detourRatio = routeDistance / Math.max(directToEnd, 1);
  const travelMinutes = estimateTravelMinutes(routeDistance, values.travelMode);
  const stayMinutes = places.reduce((sum, place) => sum + place.estimatedStayMinutes, 0);
  const totalMinutes = travelMinutes + stayMinutes;
  const uniqueTypeCount = new Set(places.map((place) => place.type)).size;
  const preferredHits = places.filter((place) => preferredTypes.includes(place.type)).length;
  const roleScore = scoreRouteRoles(places, values);
  const budgetScore = places.reduce((sum, place) => sum + scoreBudget(place, values), 0);

  let score = 120;
  score += preferredHits * 18;
  score += uniqueTypeCount * 12;
  score += roleScore;
  score += budgetScore;
  score -= Math.abs(totalMinutes - profile.targetMinutes) * 0.8;
  score -= Math.max(0, totalMinutes - profile.maxMinutes) * 4;
  score -= Math.max(0, detourRatio - 2.2) * 22;
  score -= farthest / 1200;

  if (values.timeBudget === "1小时" && farthest > 2200) score -= 35;
  if (values.travelMode === "步行" && routeDistance > 4500) score -= 35;
  if (values.travelMode === "骑行" && routeDistance > 11000) score -= 18;
  if (values.budget === "低预算" && places.some((place) => place.type === "shopping")) score -= 24;

  return score;
}

async function buildRouteLegs(start: { lat: number; lng: number }, places: Place[], mode: QuestFormValues["travelMode"]) {
  const routeLegs = [];
  let cursor = start;
  for (const place of places) {
    const leg = await planRoute(cursor, place.location, mode);
    routeLegs.push(leg);
    cursor = place.location;
  }
  return routeLegs;
}

function uniquePlaces(places: Place[]) {
  return [...new Map(places.map((place) => [place.id, place])).values()];
}

function keywordForType(type: PlaceType, values: QuestFormValues) {
  const dict: Record<PlaceType, string> = {
    cafe: "咖啡馆",
    park: "公园 散步",
    bookstore: "书店",
    museum: "博物馆",
    restaurant: "美食 餐厅 小吃",
    library: "图书馆 学习",
    gallery: "艺术馆",
    scenic: "景点 拍照",
    shopping: "商圈 夜景",
    street: "街区 胡同 拍照",
    river: "河边 公园",
  };
  const budgetSuffix =
    values.budget === "低预算"
      ? " 免费 平价"
      : values.budget === "不限"
        ? " 评分高 特色"
        : " 推荐";
  const moodSuffix = values.mood === "夜景" ? " 夜间 开放" : values.mood === "安静" ? " 安静 人少" : "";
  return `${dict[type]}${budgetSuffix}${moodSuffix}`;
}

function pick<T>(items: T[]) {
  return items[Math.floor(Math.random() * items.length)];
}

function buildStory(theme: string, values: QuestFormValues, places: Place[], weather: string) {
  return `今天的主题是「${theme}」。从${values.startAddress}出发，先把脚步交给${places[0].name}，再让${places[1].name}把城市噪音调小，最后去${places[2].name}收下盲盒终点。${weather}，适合用${values.travelMode}完成一次${values.budget}、${values.mood}取向的城市小冒险。`;
}

function scoreSinglePlace(place: Place, start: { lat: number; lng: number }, values: QuestFormValues, radius: number) {
  const distance = distanceMeters(start, place.location);
  let score = 80 - (distance / radius) * 28;
  score += scoreBudget(place, values);
  if (values.mood === "安静" && ["bookstore", "cafe", "park", "library"].includes(place.type)) score += 10;
  if (values.mood === "文艺" && ["bookstore", "gallery", "museum", "cafe"].includes(place.type)) score += 10;
  if (values.mood === "放松" && ["park", "river", "cafe"].includes(place.type)) score += 10;
  if (values.mood === "拍照" && ["scenic", "street", "park", "shopping"].includes(place.type)) score += 10;
  if (values.mood === "美食" && ["restaurant", "cafe"].includes(place.type)) score += 10;
  if (values.mood === "学习" && ["library", "bookstore", "cafe"].includes(place.type)) score += 10;
  if (values.mood === "夜景" && ["shopping", "scenic", "street"].includes(place.type)) score += 10;
  return score;
}

function scoreBudget(place: Place, values: QuestFormValues) {
  const text = `${place.name} ${place.address} ${place.clue} ${place.reason}`;
  if (values.budget === "不限") return place.type === "museum" || place.type === "restaurant" || place.type === "shopping" ? 8 : 2;
  if (values.budget === "正常") return place.type === "shopping" ? -4 : 4;

  let score = 0;
  if (["park", "street", "library", "bookstore", "scenic", "river"].includes(place.type)) score += 10;
  if (["restaurant", "shopping"].includes(place.type)) score -= 12;
  if (/免费|公园|街|图书|校园|广场|低预算|平价/.test(text)) score += 8;
  if (/商场|购物|高端|精品|餐厅/.test(text)) score -= 8;
  return score;
}

function scoreRouteRoles(places: Place[], values: QuestFormValues) {
  let score = 0;
  const [first, second, third] = places;
  if (["cafe", "bookstore", "library", "restaurant"].includes(first.type)) score += 12;
  if (["park", "river", "street", "scenic", "museum", "gallery"].includes(second.type)) score += 10;
  if (["scenic", "street", "park", "shopping", "museum"].includes(third.type)) score += 12;
  if (values.mood === "美食" && third.type === "restaurant") score += 8;
  if (values.mood === "夜景" && ["shopping", "scenic", "street"].includes(third.type)) score += 12;
  return score;
}

function adjustStayMinutes(place: Place, values: QuestFormValues): Place {
  const factor = values.timeBudget === "1小时" ? 0.65 : values.timeBudget === "2小时" ? 0.85 : 1.05;
  const modeFactor = values.travelMode === "驾车" || values.travelMode === "公交" ? 0.9 : 1;
  const minutes = Math.max(18, Math.round(place.estimatedStayMinutes * factor * modeFactor));
  return { ...place, estimatedStayMinutes: minutes };
}

function estimateTravelMinutes(distanceMetersValue: number, mode: QuestFormValues["travelMode"]) {
  const speedKmh = {
    步行: 4.3,
    骑行: 11,
    公交: 16,
    驾车: 24,
  }[mode];
  return Math.round((distanceMetersValue / 1000 / speedKmh) * 60);
}

function buildCopyText(
  theme: string,
  values: QuestFormValues,
  places: Place[],
  distanceMetersValue: number,
  minutes: number,
  story: string,
) {
  const distance = (distanceMetersValue / 1000).toFixed(1);
  return `我刚抽到一条 CityBox 城市盲盒路线：${theme}\n城市：${values.city}\n方式：${values.travelMode}，预计 ${distance}km / ${minutes}分钟\n路线：${places.map((place) => place.name).join(" -> ")}\n${story}`;
}
