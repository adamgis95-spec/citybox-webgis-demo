import { useCallback, useState } from "react";
import { ControlPanel } from "./components/ControlPanel";
import { MapView } from "./components/MapView";
import { QuestPanel } from "./components/QuestPanel";
import { generateQuest } from "./services/questService";
import type { Place, Quest, QuestFormValues } from "./types";

const initialValues: QuestFormValues = {
  city: "北京",
  startAddress: "北京师范大学",
  timeBudget: "2小时",
  travelMode: "步行",
  mood: "文艺",
  budget: "低预算",
};

export default function App() {
  const [values, setValues] = useState(initialValues);
  const [quest, setQuest] = useState<Quest | null>(null);
  const [unlockedCount, setUnlockedCount] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleGenerate = useCallback(async () => {
    setIsGenerating(true);
    setCopied(false);
    try {
      const nextQuest = await generateQuest(values);
      setQuest(nextQuest);
      setUnlockedCount(1);
      setSelectedPlaceId(nextQuest.places[0]?.id ?? null);
    } finally {
      setIsGenerating(false);
    }
  }, [values]);

  const handleReset = useCallback(() => {
    void handleGenerate();
  }, [handleGenerate]);

  const handleUnlock = () => {
    if (!quest) return;
    setUnlockedCount((count) => {
      const next = Math.min(count + 1, quest.places.length);
      setSelectedPlaceId(quest.places[next - 1]?.id ?? null);
      return next;
    });
  };

  const handleSelectPlace = (place: Place | null) => {
    setSelectedPlaceId(place?.id ?? null);
  };

  const handleCopy = async () => {
    if (!quest) return;
    await navigator.clipboard.writeText(quest.copyText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <main className="app-shell">
      <ControlPanel
        values={values}
        isGenerating={isGenerating}
        onChange={setValues}
        onGenerate={handleGenerate}
        onReset={handleReset}
      />
      <div className="workspace">
        <MapView quest={quest} unlockedCount={unlockedCount} selectedPlaceId={selectedPlaceId} onSelectPlace={handleSelectPlace} />
        <QuestPanel quest={quest} unlockedCount={unlockedCount} copied={copied} onUnlock={handleUnlock} onCopy={handleCopy} />
      </div>
    </main>
  );
}
