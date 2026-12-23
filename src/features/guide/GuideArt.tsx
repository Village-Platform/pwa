import type { CSSProperties, ReactNode } from "react";
import Icon from "../../components/Icon.jsx";
import type { GuidePageId } from "../../lib/guide";

// One picture per page: a small copy of the real screen, drawn with the app's own icons and colours, so it
// follows the theme. No words in it (bars stand for text), so nothing needs translating or grows with the
// font. Decorative: the page's sentence says the same.

const Bar = ({ className = "" }) => <span className={`block h-2.5 rounded-full bg-line ${className}`} />;
const Card = ({ children, className = "", pad = "p-3" }: { children: ReactNode; className?: string; pad?: string }) => (
  <div className={`rounded-[16px] bg-surface border border-line ${pad} ${className}`}>{children}</div>
);
const Tile = ({ icon, className = "" }: { icon: string; className?: string }) => (
  <span className={`grid place-items-center rounded-[12px] bg-primary/12 text-brand ${className}`}>
    <Icon name={icon} size={26} />
  </span>
);
const Round = ({ icon, className = "" }: { icon: string; className?: string }) => (
  <span className={`grid place-items-center size-10 rounded-full ${className}`}>
    <Icon name={icon} size={20} />
  </span>
);

const FirmRow = ({ icon, call = false }: { icon: string; call?: boolean }) => (
  <Card className="flex items-center gap-3">
    <Tile icon={icon} className="size-12 shrink-0" />
    <span className="flex-1 space-y-2">
      <Bar className="w-4/5 bg-muted/50" />
      <Bar className="w-1/2" />
    </span>
    <Round icon="phone" className={call ? "bg-primary text-onPrimary" : "bg-surface2 text-brand"} />
  </Card>
);

function Firms() {
  return (
    <div className="space-y-2.5">
      <div className="h-10 rounded-full bg-surface border border-line flex items-center gap-2 px-3 text-muted">
        <Icon name="search" size={18} />
        <Bar className="w-1/3" />
      </div>
      <FirmRow icon="storefront" call />
      <FirmRow icon="medicalServices" />
    </div>
  );
}

function News() {
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <Round icon="person" className="bg-surface2 text-muted" />
        <span className="flex-1 space-y-2">
          <Bar className="w-2/5 bg-muted/50" />
          <Bar className="w-1/4" />
        </span>
      </div>
      <Tile icon="image" className="h-20 w-full" />
      <div className="flex gap-2">
        <span className="h-9 flex-1 rounded-full bg-primary text-onPrimary grid place-items-center">
          <Icon name="thumbUp" size={18} />
        </span>
        <span className="h-9 flex-1 rounded-full bg-surface2 text-brand grid place-items-center">
          <Icon name="chatBubbleOutline" size={18} />
        </span>
      </div>
    </Card>
  );
}

function Market() {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {["phoneAndroid", "home", "electricBolt", "shoppingBag"].map((icon, i) => (
        <Card key={icon} pad="p-2" className="space-y-2">
          <Tile icon={icon} className="h-14 w-full" />
          <Bar className="w-4/5" />
          <Bar className={`w-1/2 ${i === 0 ? "bg-primary" : "bg-muted/50"}`} />
        </Card>
      ))}
    </div>
  );
}

function Food() {
  return (
    <div className="space-y-2.5">
      {[true, false].map((picked) => (
        <Card key={String(picked)} className="flex items-center gap-3">
          <Tile icon="restaurant" className="size-14 shrink-0" />
          <span className="flex-1 space-y-2">
            <Bar className="w-4/5 bg-muted/50" />
            <Bar className="w-1/3" />
          </span>
          <Round
            icon={picked ? "check" : "plus"}
            className={picked ? "bg-primary text-onPrimary" : "bg-surface2 text-brand"}
          />
        </Card>
      ))}
      <div className="h-11 rounded-[12px] bg-primary text-onPrimary flex items-center justify-center gap-2">
        <Icon name="cart" size={20} />
        <span className="block h-2.5 w-16 rounded-full bg-onPrimary/60" />
      </div>
    </div>
  );
}

function Add() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2.5">
        {["storefront", "news", "addCircle"].map((icon) => (
          <Card key={icon} pad="p-2" className="space-y-3">
            <Tile icon={icon} className="h-14 w-full" />
            <Bar className="w-3/4 mx-auto" />
          </Card>
        ))}
      </div>
      {/* The tab bar, with the + in the middle */}
      <Card pad="px-4 py-2" className="flex items-center justify-between text-muted">
        <Icon name="home" size={22} />
        <Icon name="explore" size={22} />
        <span className="size-12 rounded-[16px] bg-primary text-onPrimary grid place-items-center ring-4 ring-primary/20">
          <Icon name="plus" size={26} />
        </span>
        <Icon name="news" size={22} />
        <Icon name="shoppingBag" size={22} />
      </Card>
    </div>
  );
}

const ART = { firms: Firms, news: News, market: Market, food: Food, add: Add };

export default function GuideArt({ page }: { page: Exclude<GuidePageId, "install"> }) {
  const Art = ART[page];
  return (
    // --spacing in px (it is in rem): the picture keeps its size when the browser's text is larger.
    <div
      aria-hidden="true"
      style={{ "--spacing": "4px" } as CSSProperties}
      className="w-full max-w-[320px] mx-auto rounded-[24px] bg-primary/8 p-5"
    >
      <Art />
    </div>
  );
}
