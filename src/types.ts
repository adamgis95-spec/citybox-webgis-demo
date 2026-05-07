export type Mood = "安静" | "随机" | "文艺" | "放松" | "拍照" | "美食" | "学习" | "夜景";
export type TravelMode = "步行" | "骑行" | "公交" | "驾车";
export type TimeBudget = "1小时" | "2小时" | "半天";
export type MoneyBudget = "低预算" | "正常" | "不限";

export type PlaceType =
  | "cafe"
  | "park"
  | "bookstore"
  | "museum"
  | "restaurant"
  | "library"
  | "gallery"
  | "scenic"
  | "shopping"
  | "street"
  | "river";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface QuestFormValues {
  city: string;
  startAddress: string;
  timeBudget: TimeBudget;
  travelMode: TravelMode;
  mood: Mood;
  budget: MoneyBudget;
}

export interface Place {
  id: string;
  name: string;
  address: string;
  location: LatLng;
  type: PlaceType;
  clue: string;
  reason: string;
  estimatedStayMinutes: number;
}

export interface RouteLeg {
  from: LatLng;
  to: LatLng;
  distanceMeters: number;
  durationMinutes: number;
  path: LatLng[];
}

export interface Quest {
  id: string;
  theme: string;
  start: Place;
  places: Place[];
  routeLegs: RouteLeg[];
  totalDistanceMeters: number;
  totalDurationMinutes: number;
  weather?: WeatherInfo;
  copyText: string;
  story: string;
}

export interface WeatherInfo {
  city: string;
  text: string;
  temperature: string;
  wind?: string;
}

export interface PoiSearchOptions {
  keyword: string;
  center: LatLng;
  radius: number;
  city?: string;
}
