# 城市盲盒探索器 CityBox

一个 React + Vite + TypeScript 的 WebGIS MVP demo。用户输入城市、出发地点、时间、心情偏好和出行方式后，系统生成 3 个城市探索地点，并通过“解锁下一站”的方式逐步揭示路线，最终生成可复制的城市探索卡文案。

## 运行

```bash
npm install
npm run dev
```

启动后访问终端提示的本地地址，通常是 `http://localhost:5173`。

## 百度地图配置

项目支持两类百度能力：

```bash
cp .env.example .env
```

在 `.env` 中填写：

```bash
VITE_BAIDU_MAP_AK=your_browser_ak
BAIDU_WEB_SERVICE_AK=your_server_or_web_service_ak
BAIDU_MAP_AUTH_TOKEN=your_agent_plan_api_key
```

`VITE_BAIDU_MAP_AK` 用于前端加载百度地图 JS API 底图。

`BAIDU_WEB_SERVICE_AK` 用于本地后端代理调用百度 Web 服务 API，包括真实地理编码、POI 搜索和路线规划。没有单独服务端 AK 时，后端会临时尝试使用 `VITE_BAIDU_MAP_AK`，但更建议单独创建服务端 AK。

`BAIDU_MAP_AUTH_TOKEN` 用于本地后端代理调用百度 Agent Plan，不会暴露到浏览器。截图里 `sk-ap-...` 开头的 API Key 应该填在这里。当前它主要作为天气与 Agent 能力备用。

没有 `VITE_BAIDU_MAP_AK` 时页面会进入 mock 地图模式。百度接口调用失败时，地点、路线、天气会自动回退到 mock 数据。

## 地图与服务层

核心接口位于 `src/services/mapService.ts`：

- `geocodeAddress(address, city)`：地址转经纬度
- `searchPOI(keyword, center, radius)`：周边 POI 搜索
- `planRoute(origin, destination, mode)`：路线规划
- `getWeather(city)`：天气查询

当前项目已经内置本地后端代理，`npm run dev` 会同时启动：

- 前端 Vite：`http://localhost:5173`
- 本地 API 代理：`http://127.0.0.1:8787`

前端 `mapService.ts` 会先请求本地 `/api/*`。后端优先调用百度 Web 服务 API：

- `GET https://api.map.baidu.com/geocoding/v3/`
- `GET https://api.map.baidu.com/place/v2/search`
- `GET https://api.map.baidu.com/directionlite/v1/walking`
- `GET https://api.map.baidu.com/directionlite/v1/riding`
- `GET https://api.map.baidu.com/directionlite/v1/driving`

Agent Plan 作为补充：

- `GET https://api.map.baidu.com/agent_plan/v1/geocoding`
- `GET https://api.map.baidu.com/agent_plan/v1/place`
- `GET https://api.map.baidu.com/agent_plan/v1/direction`
- `GET https://api.map.baidu.com/agent_plan/v1/weather`

鉴权方式为请求头 `Authorization: Bearer $BAIDU_MAP_AUTH_TOKEN`。不要把该 token 放进前端环境变量。

## 项目结构

```text
src/
  App.tsx
  main.tsx
  styles.css
  types.ts
  components/
    ControlPanel.tsx
    MapView.tsx
    PlaceCard.tsx
    QuestPanel.tsx
  data/
    mockPois.ts
  services/
    mapService.ts
    questService.ts
```

## MVP 能力

- 左侧控制面板 + 右侧地图布局
- 心情偏好驱动的 POI 类型选择
- 3 站城市盲盒路线生成
- 起点、已解锁地点和未解锁问号 marker
- 已解锁路线 polyline
- marker 点击地点卡片
- 路线进度条和逐站解锁
- 完成探索后生成总结卡片与分享文案
