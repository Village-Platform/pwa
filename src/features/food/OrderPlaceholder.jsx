import { useLocation, useNavigate } from "react-router-dom";
import { GhostButton, MessageBox, ScreenTitle } from "../../components/ui.jsx";
import { S } from "../../lib/strings";

/**
 * Where checkout lands after an order is placed.
 * TODO(feat/food-orders): replace with the order screen (status, timeline, tracking, cancel).
 */
export default function OrderPlaceholder() {
  const nav = useNavigate();
  const restaurantName = useLocation().state?.restaurantName;
  return (
    <div className="pb-6">
      <ScreenTitle title={S.foodOrderTitle} subtitle={restaurantName ? S.foodCartFrom(restaurantName) : null} />
      <MessageBox text={S.foodHintPending} />
      <div className="px-4">
        <GhostButton className="w-full" onClick={() => nav("/food", { replace: true })}>
          {S.foodTitle}
        </GhostButton>
      </div>
    </div>
  );
}
