import { Check, Clipboard, LockKeyhole, Sparkles, Unlock } from "lucide-react";
import type { Quest } from "../types";
import { PlaceCard } from "./PlaceCard";

interface QuestPanelProps {
  quest: Quest | null;
  unlockedCount: number;
  copied: boolean;
  onUnlock: () => void;
  onCopy: () => void;
}

export function QuestPanel({ quest, unlockedCount, copied, onUnlock, onCopy }: QuestPanelProps) {
  if (!quest) {
    return (
      <section className="quest-panel empty">
        <Sparkles size={22} />
        <h2>先抽一条城市盲盒路线</h2>
        <p>输入城市、时间和心情偏好后，系统会生成 3 个未知探索地点，并在地图上逐步揭晓。</p>
      </section>
    );
  }

  const finished = unlockedCount >= quest.places.length;

  return (
    <section className="quest-panel">
      <div className="quest-header">
        <div>
          <p className="eyebrow">今日主题</p>
          <h2>{quest.theme}</h2>
        </div>
        <span className="weather-pill">{quest.weather?.text}</span>
      </div>

      <div className="progress-line" aria-label="路线进度">
        {["起点", "第一站", "第二站", "神秘终点"].map((step, index) => (
          <div className={`progress-step ${index <= unlockedCount ? "active" : ""}`} key={step}>
            <span>{index === 0 || index <= unlockedCount ? <Check size={13} /> : <LockKeyhole size={13} />}</span>
            <p>{step}</p>
          </div>
        ))}
      </div>

      <div className="places-stack">
        {quest.places.map((place, index) => (
          <PlaceCard key={place.id} place={place} index={index} locked={index >= unlockedCount} />
        ))}
      </div>

      {!finished ? (
        <button className="unlock-button" type="button" onClick={onUnlock}>
          <Unlock size={18} />
          解锁下一站
        </button>
      ) : (
        <div className="summary-card">
          <div className="summary-grid">
            <span>总距离</span>
            <strong>{(quest.totalDistanceMeters / 1000).toFixed(1)} km</strong>
            <span>预计总时间</span>
            <strong>{quest.totalDurationMinutes} 分钟</strong>
          </div>
          <p>{quest.story}</p>
          <button className="copy-button" type="button" onClick={onCopy}>
            <Clipboard size={17} />
            {copied ? "已复制分享文案" : "复制分享文案"}
          </button>
        </div>
      )}
    </section>
  );
}
