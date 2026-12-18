// Shapes of the API's JSON (docs/engineering/api-reference.md). Fields the web app never reads are
// left out; add them when a screen needs them.

/** `{ data }` for one record, `{ data, meta }` for a page. */
export interface Envelope<T> {
  data: T;
  meta?: PageMeta;
}
export interface PageMeta {
  page?: number;
  per_page?: number;
  total?: number;
  total_pages?: number;
  /** Notifications only. */
  unread_count?: number;
  /** After a password change: the only token that still works. */
  token?: string;
}
export type Page<T> = Envelope<T[]>;

export type Role = "user" | "firm_admin" | "admin" | "super_admin";

export interface User {
  id: number;
  name: string;
  phone: string;
  email: string | null;
  role: Role;
  created_at?: string;
  /** Granted by a super admin only (backend #236). Missing on older API versions: treat as false. */
  verified?: boolean;
}

/** Someone else's public card (`PublicUserSerializer.summary`): a firm's owner or an article's author. */
export interface PublicUser {
  id: number;
  name: string;
  avatar_url?: string | null;
  /** Granted by a super admin only (backend #236). Missing on older API versions: treat as false. */
  verified?: boolean;
}

/** Fields of `PATCH /me`. */
export interface UserUpdate {
  name?: string;
  phone?: string;
  email?: string | null;
  password?: string;
  password_confirmation?: string;
  /** Required only when the phone changes. */
  current_password?: string;
}

export interface Category {
  id: number;
  name: string;
  description?: string | null;
  icon: string | null;
  icon_url: string | null;
  position?: number;
  active?: boolean;
}

export type FirmStatus = "pending" | "active" | "suspended";

/** What the server lets the caller do with a record. A UI hint: the policy decides every request. */
export interface FirmCan {
  update: boolean;
  destroy: boolean;
  moderate: boolean;
  review: boolean;
}

export interface Firm {
  id: number;
  name: string;
  description: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  working_hours: string | null;
  status: FirmStatus;
  rejection_reason: string | null;
  owner_id: number;
  /** The owner's public card; null for staff-owned entries, missing on older API versions. */
  owner?: PublicUser | null;
  category: Pick<Category, "id" | "name" | "icon" | "icon_url">;
  created_at: string;
  can?: Partial<FirmCan>;
}

/** The body of create / update. Nulls are sent on purpose: a cleared field is cleared on the server. */
export interface FirmInput {
  category_id: number | null;
  name: string;
  description: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  working_hours: string | null;
  /** Super admins only. */
  status?: FirmStatus;
}

export type ArticleKind = "news" | "article" | "announcement";
export type ReviewStatus = "pending" | "approved" | "rejected";

export interface Article {
  id: number;
  title: string;
  body: string;
  kind: ArticleKind;
  published_at: string | null;
  review_status: ReviewStatus;
  rejection_reason: string | null;
  created_at?: string;
  author: PublicUser;
  can?: { update?: boolean; destroy?: boolean; review?: boolean };
}

export interface ArticleInput {
  title: string;
  body: string;
  kind: ArticleKind;
  published_at: string | null;
}

export interface AppNotification {
  id: number;
  kind: string;
  title: string;
  body: string;
  data?: { screen?: string; id?: number | string; [key: string]: unknown };
  read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface SubscriptionPlan {
  id: number;
  name: string;
  description?: string | null;
  price_cents: number;
  duration_days: number;
  max_firms: number;
}

export interface PaymentMethod {
  key: string;
  name: string;
  account: string | null;
}

/** `status` is what is stored; `state` is derived from the dates. */
export type SubscriptionState = "pending" | "rejected" | "scheduled" | "current" | "expired";

export interface Subscription {
  id: number;
  status: "pending" | "active" | "rejected";
  state: SubscriptionState;
  plan: Pick<SubscriptionPlan, "id" | "name" | "duration_days" | "max_firms">;
  payment_method: string;
  amount_cents: number;
  currency?: string;
  transaction_reference: string;
  payer_phone: string | null;
  notes: string | null;
  has_payment_screenshot: boolean;
  days_left: number | null;
  starts_at: string | null;
  ends_at: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export interface AuthResult {
  token: string;
  user: User;
}

/** GET app_config `support`. `message` has a server default; the others are null when unset. */
export interface SupportConfig {
  instapay: string | null;
  instapay_link: string | null;
  vodafone_cash: string | null;
  message: string | null;
}

/** GET app_config `contact`. `whatsapp` is digits only. */
export interface ContactConfig {
  facebook_url: string | null;
  whatsapp: string | null;
}

/** GET app_config. `features` is worked out per caller from the token. */
export interface AppConfig {
  features: Record<string, boolean>;
  support?: SupportConfig;
  contact?: ContactConfig;
  android?: { min_version_code: number | null };
  dorfsys_api_url?: string | null;
}

// Food delivery: DorfSys's public shapes (Android data/food/FoodDtos.kt, backend docs/food-ordering.md).
// DorfSys is another company's server: no { data } envelope, each route answers its own object.
// Money is in piasters (cents). lib/food/dorfsys.ts fills the defaults Android's DTOs have.

/** GET aghour/restaurants (each item) and GET public/restaurants/{slug}. */
export interface FoodRestaurant {
  slug: string;
  name: string;
  name_ar: string | null;
  logo_url: string | null;
  address: string | null;
  open_now: boolean;
  accepting_orders: boolean;
  delivery_fee_cents: number;
  service_fee_cents: number;
}

/** GET public/restaurants/{slug}/menu: only what can be ordered right now is listed. */
export interface FoodMenu {
  restaurant_slug: string;
  categories: FoodCategory[];
}

export interface FoodCategory {
  id: number;
  name: string;
  items: FoodItem[];
}

/** `price_cents` is the item's price, or its cheapest size's when it has `variants` (then one must be picked). */
export interface FoodItem {
  id: number;
  name: string;
  description: string;
  price_cents: number;
  photo_url: string | null;
  variants: FoodVariant[];
  option_groups: FoodOptionGroup[];
}

/** A size, priced as a whole. */
export interface FoodVariant {
  id: number;
  name: string;
  name_ar: string;
  price_cents: number;
}

/** Extras: "pick one" when `max_choices` is 1, else "pick up to max_choices"; `required` needs a pick. */
export interface FoodOptionGroup {
  id: number;
  name: string;
  required: boolean;
  max_choices: number;
  options: FoodOption[];
}

export interface FoodOption {
  id: number;
  name: string;
  price_delta_cents: number;
}

/** One line of POST aghour/restaurants/{slug}/orders. DorfSys prices it: no prices go up. */
export interface FoodOrderItemRequest {
  menu_item_id: number;
  quantity: number;
  variant_id: number | null;
  option_ids: number[];
}

/**
 * The order body. No name or phone: DorfSys takes them from the DorfSys token. `null` lat/lng and
 * `variant_id` are sent as null, as Android does (kotlinx explicitNulls).
 */
export interface FoodOrderRequest {
  delivery_address: string;
  delivery_lat: number | null;
  delivery_lng: number | null;
  notes: string;
  items: FoodOrderItemRequest[];
}

/** 201 (new) or 200 (the same Idempotency-Key replayed). */
export interface FoodPlacedOrder {
  tracking_token: string;
  status_url: string;
}

/**
 * An order status: pending, received, preparing, ready, out_for_delivery, delivered, cancelled.
 * Kept as a string: a status DorfSys adds later must not break the screens (lib/food/status.ts).
 */
export type FoodOrderStatus = string;

/** One row of GET aghour/me/orders. */
export interface FoodOrderSummary {
  tracking_token: string;
  restaurant_slug: string;
  restaurant_name: string;
  status: FoodOrderStatus;
  cancel_reason: string | null;
  total_cents: number;
  created_at: string | null;
}

/** GET aghour/me/orders: 20 a page, newest first; `next_before` is the next page's cursor, null at the end. */
export interface FoodMyOrders {
  orders: FoodOrderSummary[];
  next_before: string | null;
}

export interface FoodOrderLine {
  name: string;
  quantity: number;
  unit_price_cents: number;
  variant: { name: string; name_ar: string } | null;
  options: { group_name: string; name: string; price_delta_cents: number }[];
}

/**
 * GET aghour/orders/{token} (the user's own orders only) and the answer of POST public/orders/{token}/cancel.
 * `steps`: when the order reached each status, null when it has not. The delivery address and pin come
 * only from the aghour route.
 */
export interface FoodOrder {
  status: FoodOrderStatus;
  cancel_reason: string | null;
  restaurant_slug: string;
  created_at: string | null;
  steps: Record<string, string | null>;
  items: FoodOrderLine[];
  subtotal_cents: number;
  delivery_fee_cents: number;
  service_fee_cents: number;
  total_cents: number;
  restaurant_name: string;
  restaurant_phone: string | null;
  delivery_address: string | null;
  delivery_lat: number | null;
  delivery_lng: number | null;
}

/** GET aghour/orders/{token}/tracking (inside `data`): only while the order is out for delivery. */
export interface FoodTracking {
  status: FoodOrderStatus;
  /** First name only. */
  driver: { first_name: string | null } | null;
  /** Null when the driver sent no fix in the last 5 minutes. */
  position: FoodPosition | null;
  /** Straight line to the delivery pin; null without a pin or a position. */
  distance_m: number | null;
}

export interface FoodPosition {
  lat: number;
  lng: number;
  recorded_at: string | null;
}

/** POST dorfsys/token (our backend): a JWT DorfSys accepts for this user, ~15 minutes. */
export interface DorfsysToken {
  token: string;
  expires_at: string;
}
