import { BookOpen, Camera, Coffee, Landmark, MapPin, ShoppingBag, Soup, Trees, Waves } from "lucide-react";
import type { ReactNode } from "react";
import type { Place, PlaceType } from "../types";

interface PlaceCardProps {
  place: Place;
  index: number;
  locked?: boolean;
  compact?: boolean;
}

const typeIcon: Record<PlaceType, ReactNode> = {
  cafe: <Coffee size={18} />,
  park: <Trees size={18} />,
  bookstore: <BookOpen size={18} />,
  museum: <Landmark size={18} />,
  restaurant: <Soup size={18} />,
  library: <BookOpen size={18} />,
  gallery: <Camera size={18} />,
  scenic: <Camera size={18} />,
  shopping: <ShoppingBag size={18} />,
  street: <MapPin size={18} />,
  river: <Waves size={18} />,
};

export function PlaceCard({ place, index, locked = false, compact = false }: PlaceCardProps) {
  return (
    <article className={`place-card ${locked ? "locked" : ""} ${compact ? "compact" : ""}`}>
      <div className="place-icon">{locked ? "?" : typeIcon[place.type]}</div>
      <div className="place-content">
        <div className="place-topline">
          <span>第{index + 1}站</span>
          <span>{place.estimatedStayMinutes}分钟</span>
        </div>
        <h3>{locked ? (index === 2 ? "神秘终点" : place.clue) : place.name}</h3>
        <p className="clue">{place.clue}</p>
        {!locked && (
          <>
            <p>{place.reason}</p>
            <small>{place.address}</small>
          </>
        )}
      </div>
    </article>
  );
}
