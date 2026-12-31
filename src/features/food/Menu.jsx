import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Icon from "../../components/Icon.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { toast } from "../../components/Toast.jsx";
import {
  Badge,
  Dialog,
  FilterChipsRow,
  MessageBox,
  ScreenTitle,
  SearchPill,
  SkeletonRows,
} from "../../components/ui.jsx";
import { orderValue, track } from "../../lib/analytics";
import { MAX_ITEMS, cartStore, itemCount, lineTotalCents, subtotalCents, useCart } from "../../lib/food/cart";
import { useFoodFlags } from "../../lib/food/flags";
import { initialChoice, isComplete, toLine } from "../../lib/food/itemChoice";
import {
  deliveryFeeText,
  isSimpleItem,
  itemPriceText,
  restaurantCanOrder,
  restaurantSupported,
  restaurantName,
  restaurantOpen,
} from "../../lib/food/model";
import { PICKUP, offered } from "../../lib/food/orderType";
import { itemMatches, foodSearchKey } from "../../lib/food/search";
import { arabicNumber } from "../../lib/format";
import { S } from "../../lib/strings";
import ItemSheet from "./ItemSheet.jsx";
import {
  AddCircle,
  CartBar,
  ORDER_TYPE_ICON,
  CartButton,
  OfflineBanner,
  OpenBadge,
  RestaurantLogo,
  errorText,
} from "./parts.jsx";
import { useMenu } from "./useFood";
import { useQrEntry } from "./useQrEntry";
import RestaurantRating from "./RestaurantRating";

/**
 * One restaurant's menu (Android MenuScreen). Category chips jump to their section and follow the
 * scroll. Items can be picked only when this user may order, the restaurant takes orders now and the
 * menu is not the offline copy; otherwise the menu is read-only, with a note saying why.
 */
export default function Menu() {
  useQrEntry();
  const { slug } = useParams();
  const nav = useNavigate();
  const load = useMenu(slug);
  const orderingOn = useFoodFlags().mayOrder === true;
  const cart = useCart();
  const [choosing, setChoosing] = useState(null);
  /** { name, line }: the cart holds another restaurant's items; asking before emptying it. */
  const [confirmReplace, setConfirmReplace] = useState(null);

  const { error, data, offline } = load;
  useEffect(() => {
    if (error && data) toast(error.message || S.genericError);
  }, [error, data]);
  // Fresh fees and name for a cart from this restaurant (never from the offline copy).
  useEffect(() => {
    if (data && !offline) cartStore.updateRestaurant(data.restaurant);
  }, [data, offline]);

  const restaurant = data?.restaurant;
  const shownSlug = restaurant?.slug;
  useEffect(() => {
    if (shownSlug) track("view_menu", { restaurant_slug: shownSlug });
  }, [shownSlug]);
  const canOrder = !!restaurant && restaurantCanOrder(restaurant) && !offline && orderingOn;

  const add = (line, replace = false) => {
    if (!restaurant) return;
    const result = cartStore.add(restaurant, line, replace);
    if (result === "added") {
      track("add_to_cart", { ...orderValue(restaurant.slug, lineTotalCents(line)), quantity: line.quantity });
      setChoosing(null);
      toast(S.foodAdded);
    } else if (result === "full") {
      toast(S.foodCartFull(MAX_ITEMS));
    } else {
      setConfirmReplace({ name: result.otherRestaurant, line });
    }
  };
  // Nothing to choose: one tap adds it. Otherwise the sheet picks the size and extras.
  const onItem = (item) => {
    if (!canOrder) return;
    if (isSimpleItem(item)) add(toLine(initialChoice(item)));
    else setChoosing(initialChoice(item));
  };
  const openCart = () => nav("/food/cart", { state: { fromMenu: slug } });
  const cartHere = orderingOn && cart?.restaurantSlug === slug && cart.lines.length > 0 ? cart : null;
  // How many of each item this restaurant's cart holds, for the «في السلة» marks.
  const inCart = new Map();
  for (const l of cartHere?.lines ?? []) inCart.set(l.menuItemId, (inCart.get(l.menuItemId) ?? 0) + l.quantity);

  return (
    <div className={`compose-text ${cartHere ? "pb-24" : "pb-6"}`}>
      <ScreenTitle
        title={restaurant ? restaurantName(restaurant) : ""}
        action={orderingOn && <CartButton count={itemCount(cart)} onClick={openCart} />}
      />
      <PullToRefresh onRefresh={load.refresh}>
        {load.loading && !data ? (
          <SkeletonRows />
        ) : !data ? (
          <MessageBox text={errorText(load.error)} onRetry={load.reload} />
        ) : (
          <MenuContent
            restaurant={data.restaurant}
            menu={data.menu}
            offline={offline}
            orderingOn={orderingOn}
            canOrder={canOrder}
            inCart={inCart}
            onItem={onItem}
          />
        )}
      </PullToRefresh>
      {/* This restaurant's cart, one tap away: slides up with the first item. */}
      {orderingOn && (
        <CartBar
          cart={cartHere}
          count={itemCount(cartHere)}
          totalCents={cartHere ? subtotalCents(cartHere) : 0}
          onClick={openCart}
        />
      )}
      {choosing && (
        <ItemSheet
          choice={choosing}
          onChange={setChoosing}
          onAdd={() => isComplete(choosing) && add(toLine(choosing))}
          onDismiss={() => setChoosing(null)}
        />
      )}
      {confirmReplace && (
        <Dialog
          title={S.foodOtherRestaurantTitle}
          body={S.foodOtherRestaurantBody(confirmReplace.name)}
          confirm={S.foodOtherRestaurantConfirm}
          onConfirm={() => {
            setConfirmReplace(null);
            add(confirmReplace.line, true);
          }}
          onCancel={() => setConfirmReplace(null)}
        />
      )}
    </div>
  );
}

function MenuContent({ restaurant, menu, offline, orderingOn, canOrder, inCart, onItem }) {
  const all = menu.categories.filter((c) => c.items.length > 0);
  // Search narrows the items in place, under their categories: the chips and the list follow.
  const [query, setQuery] = useState("");
  const key = foodSearchKey(query);
  const categories =
    key === ""
      ? all
      : all.map((c) => ({ ...c, items: c.items.filter((i) => itemMatches(i, key)) })).filter((c) => c.items.length > 0);
  // Browsing only: "ordering soon" in place of "closed", which would promise an order later today.
  const note = !orderingOn
    ? S.foodOrderingSoonNote
    : !restaurantSupported(restaurant)
      ? S.foodNoKnownType
      : !restaurantOpen(restaurant)
        ? S.foodClosedNote
        : null;
  const [current, jump, headerRef, barRef] = useScrollSpy(categories);

  return (
    <>
      {all.length > 0 && (
        <div
          ref={barRef}
          className="sticky z-10 bg-page/95 backdrop-blur-sm"
          style={{ top: "calc(60px + env(safe-area-inset-top))" }}
        >
          <div className="px-4 pt-1 pb-2">
            <SearchPill
              value={query}
              onChange={setQuery}
              placeholder={S.foodMenuSearchHint}
              aria-label={S.foodMenuSearchHint}
            />
          </div>
          {categories.length > 1 && (
            <FilterChipsRow
              items={categories.map((c) => ({ value: c.id, label: c.name }))}
              selected={current}
              onSelect={jump}
              minTouchTarget
            />
          )}
        </div>
      )}
      <div className="px-4 pt-2 space-y-2">
        {/* The menu's own rating is the fresher one; an offline or older list may have another. */}
        <RestaurantHeader
          restaurant={restaurant}
          rating={menu.rating !== undefined ? menu.rating : restaurant.rating}
        />
        {offline && <OfflineBanner />}
        {note && <p className="rounded-xl bg-highlight px-3 py-2.5 text-[13px]">{note}</p>}
        {categories.length === 0 ? (
          <MessageBox text={all.length === 0 ? S.foodMenuEmpty : S.foodMenuNoMatch} />
        ) : (
          categories.map((category) => (
            <section key={category.id} aria-labelledby={`food-category-${category.id}`} className="space-y-2">
              <h2
                id={`food-category-${category.id}`}
                ref={headerRef(category.id)}
                className="text-lg font-extrabold pt-3 pb-0.5"
              >
                {category.name}
              </h2>
              {category.items.map((item) => (
                <MenuItemRow
                  key={item.id}
                  item={item}
                  canOrder={canOrder}
                  inCart={inCart.get(item.id) ?? 0}
                  onClick={() => onItem(item)}
                />
              ))}
            </section>
          ))
        )}
      </div>
    </>
  );
}

/**
 * The category in view (the last header that has scrolled under the sticky bars), and a jump to one.
 * Returns [currentId, jump(id), headerRef(id), barRef] (barRef: the sticky chips row).
 */
function useScrollSpy(categories) {
  const headers = useRef(new Map());
  const bar = useRef(null);
  // The chip tapped last stays selected while its jump scrolls (the last sections may never reach the top).
  const pinned = useRef(null);
  const [current, setCurrent] = useState(categories[0]?.id ?? null);
  const ids = categories.map((c) => c.id).join(",");

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      if (pinned.current != null) return;
      // A header counts as reached once it is under the sticky chips row.
      const line = (bar.current?.getBoundingClientRect().bottom ?? 0) + 1;
      let id = categories[0]?.id ?? null;
      for (const c of categories) {
        const el = headers.current.get(c.id);
        if (el && el.getBoundingClientRect().top <= line) id = c.id;
      }
      setCurrent(id);
    };
    // A jump's smooth scroll has ended once no scroll event came for a moment: follow the scroll again.
    let settle = 0;
    const onScroll = () => {
      if (pinned.current != null) {
        clearTimeout(settle);
        settle = setTimeout(() => {
          // Unpin without recomputing: the jump's target stays selected until the user scrolls.
          pinned.current = null;
          cancelAnimationFrame(frame);
          frame = 0;
        }, 200);
      }
      frame ||= requestAnimationFrame(update);
    };
    update();
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      removeEventListener("scroll", onScroll);
      clearTimeout(settle);
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` stands for the categories
  }, [ids]);

  const jump = (id) => {
    const el = headers.current.get(id);
    if (!el) return;
    pinned.current = id;
    setCurrent(id);
    // Put the header right under the sticky chips row.
    const below = bar.current?.getBoundingClientRect().bottom ?? 0;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - below, behavior: "smooth" });
  };
  const headerRef = (id) => (el) => {
    if (el) headers.current.set(id, el);
    else headers.current.delete(id);
  };
  return [current, jump, headerRef, bar];
}

/** The restaurant as a card: logo, name, address, and whether it takes orders and what delivery costs. */
function RestaurantHeader({ restaurant, rating }) {
  return (
    <div className="flex items-center gap-3.5 rounded-[18px] border border-line bg-surface p-[13px]">
      <RestaurantLogo url={restaurant.logo_url} size={68} />
      <div className="flex-1 min-w-0 space-y-1">
        <p className="truncate text-lg font-extrabold">{restaurantName(restaurant)}</p>
        {rating !== undefined && (
          <div className="flex">
            <RestaurantRating rating={rating} />
          </div>
        )}
        {restaurant.address?.trim() && (
          <p className="flex items-center gap-[3px] text-[13px] text-muted">
            <Icon name="place" size={14} />
            <span dir="auto" className="truncate">
              {restaurant.address}
            </span>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <OpenBadge restaurant={restaurant} />
          {offered(restaurant.order_types).map((type) => (
            <span key={type} className="flex items-center gap-[3px] text-xs font-semibold">
              <Icon name={ORDER_TYPE_ICON[type]} size={16} className="text-brand" />
              {type === PICKUP ? S.foodOrderType.pickup : deliveryFeeText(restaurant.delivery_fee_cents)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Name, description, price ("من …" when sizes differ) and photo, with a round + to add. An item already
 * in the cart is framed in green with how many («٢ في السلة»), so a second tap is a choice, not a
 * surprise. A button only while it can be ordered.
 */
function MenuItemRow({ item, canOrder, inCart, onClick }) {
  const photo = item.photo_url?.trim();
  const body = (
    <>
      <div className="flex-1 min-w-0 space-y-1">
        <p className="font-bold text-[15px]">{item.name}</p>
        {item.description.trim() && (
          <p className="text-[13px] text-muted line-clamp-2" style={{ lineHeight: "18px", paddingBlock: "5px" }}>
            {item.description}
          </p>
        )}
        <div className="flex items-center gap-2 pt-1.5">
          <span className="font-extrabold text-[15px]">{itemPriceText(item)}</span>
          {inCart > 0 && <Badge tone="green">{S.foodInCart(arabicNumber(inCart))}</Badge>}
        </div>
      </div>
      {photo ? (
        <span className="relative shrink-0">
          <img
            src={photo}
            alt=""
            loading="lazy"
            decoding="async"
            className="block w-[92px] h-[92px] rounded-[14px] object-cover bg-surface2"
          />
          {canOrder && <AddCircle className="absolute -bottom-1.5 -end-1.5" />}
        </span>
      ) : (
        canOrder && <AddCircle />
      )}
      {canOrder && <span className="sr-only">{S.foodAddItem(item.name)}</span>}
    </>
  );
  const className = `w-full min-h-[88px] flex items-center gap-3 rounded-2xl bg-surface text-start ${
    // Android draws the border inside the 12dp padding, so the web's border comes out of it.
    inCart > 0 ? "border-[1.5px] border-primary p-[10.5px]" : "border border-line p-[11px]"
  }`;
  return canOrder ? (
    <button type="button" onClick={onClick} className={`${className} active:bg-surface2`}>
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  );
}
