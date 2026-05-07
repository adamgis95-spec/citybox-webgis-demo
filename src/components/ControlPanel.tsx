import { Compass, Dice5, MapPin, Timer, WalletCards } from "lucide-react";
import type { ReactNode } from "react";
import type { MoneyBudget, Mood, QuestFormValues, TimeBudget, TravelMode } from "../types";

interface ControlPanelProps {
  values: QuestFormValues;
  isGenerating: boolean;
  onChange: (values: QuestFormValues) => void;
  onGenerate: () => void;
  onReset: () => void;
}

const timeOptions: TimeBudget[] = ["1小时", "2小时", "半天"];
const modeOptions: TravelMode[] = ["步行", "骑行", "公交", "驾车"];
const moodOptions: Mood[] = ["安静", "随机", "文艺", "放松", "拍照", "美食", "学习", "夜景"];
const budgetOptions: MoneyBudget[] = ["低预算", "正常", "不限"];

export function ControlPanel({ values, isGenerating, onChange, onGenerate, onReset }: ControlPanelProps) {
  const update = <K extends keyof QuestFormValues>(key: K, value: QuestFormValues[K]) => {
    onChange({ ...values, [key]: value });
  };

  return (
    <aside className="control-panel">
      <div className="brand-block">
        <div className="logo-mark">
          <Dice5 size={22} />
        </div>
        <div>
          <p className="eyebrow">AI WebGIS Game</p>
          <h1>城市盲盒探索器 CityBox</h1>
        </div>
      </div>

      <div className="form-card">
        <label className="field">
          <span>城市</span>
          <div className="input-shell">
            <MapPin size={17} />
            <input value={values.city} onChange={(event) => update("city", event.target.value)} />
          </div>
        </label>

        <label className="field">
          <span>出发地点</span>
          <div className="input-shell">
            <Compass size={17} />
            <input value={values.startAddress} onChange={(event) => update("startAddress", event.target.value)} />
          </div>
        </label>

        <Segmented
          icon={<Timer size={16} />}
          label="可用时间"
          options={timeOptions}
          value={values.timeBudget}
          onChange={(value) => update("timeBudget", value)}
        />

        <Segmented
          label="出行方式"
          options={modeOptions}
          value={values.travelMode}
          onChange={(value) => update("travelMode", value)}
        />

        <div className="field">
          <span>心情偏好</span>
          <div className="chip-grid">
            {moodOptions.map((mood) => (
              <button
                className={`chip ${values.mood === mood ? "active" : ""}`}
                key={mood}
                type="button"
                onClick={() => update("mood", mood)}
              >
                {mood}
              </button>
            ))}
          </div>
        </div>

        <Segmented
          icon={<WalletCards size={16} />}
          label="预算"
          options={budgetOptions}
          value={values.budget}
          onChange={(value) => update("budget", value)}
        />
      </div>

      <div className="action-row">
        <button className="primary-button" type="button" disabled={isGenerating} onClick={onGenerate}>
          {isGenerating ? "生成中..." : "生成城市盲盒路线"}
        </button>
        <button className="ghost-button" type="button" onClick={onReset}>
          重新生成
        </button>
      </div>
    </aside>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  options: T[];
  value: T;
  icon?: ReactNode;
  onChange: (value: T) => void;
}

function Segmented<T extends string>({ label, options, value, icon, onChange }: SegmentedProps<T>) {
  return (
    <div className="field">
      <span className="label-with-icon">
        {icon}
        {label}
      </span>
      <div className="segmented">
        {options.map((option) => (
          <button
            className={value === option ? "active" : ""}
            key={option}
            type="button"
            onClick={() => onChange(option)}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}
