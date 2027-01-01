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
  /** With `q`: close spellings are among the results (backend docs/search-api.md). They come last. */
  approximate?: boolean;
  /** Notifications only. */
  unread_count?: number;
  /** Who-reacted lists only: the article's reactions per kind. */
  counts?: Partial<Record<ReactionKind, number>>;
  /** After a password change: the only token that still works. */
  token?: string;
}
export type Page<T> = Envelope<T[]>;

/** One kind of result in `GET /search`: the first few, and how many there are in all. */
export interface SearchGroup<T> {
  items: T[];
  total: number;
  approximate: boolean;
}

/** `GET /search?q=`. Restaurants and emergency numbers are not here: the app matches those itself. */
export interface SearchResults {
  firms: SearchGroup<Firm>;
  listings: SearchGroup<Listing>;
  articles: SearchGroup<Article>;
}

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
  /** Which badge: "staff" or "verified"; null without one, missing on older API versions. */
  badge?: string | null;
  /** The profile picture, relative to the API host (`assetUrl`). Null without one. */
  avatar_url?: string | null;
  /** Their own supporter plan; null with none running, missing on older API versions. */
  supporter?: { since: string; until: string; hidden: boolean } | null;
}

/** Someone else's public card (`PublicUserSerializer.summary`): a firm's owner or an article's author. */
export interface PublicUser {
  id: number;
  name: string;
  avatar_url?: string | null;
  /** Granted by a super admin only (backend #236). Missing on older API versions: treat as false. */
  verified?: boolean;
  /** Which badge: "staff" or "verified"; null without one, missing on older API versions. */
  badge?: string | null;
  /** Supports the app with a paid plan. Separate from `badge`: it does not mean verified. */
  supporter?: PublicSupporter | null;
}

/** Null for everyone who is not a supporter, or hides it. `since` is a date (2026-12-31). */
export interface PublicSupporter {
  since: string;
}

/** `GET /supporter_plans`. `price` is in whole pounds. */
export interface SupporterPlan {
  id: number;
  name: string;
  price: number;
  days: number;
  /** How many the supporter may have at the same time; 0 = not in the plan, missing on older API versions. */
  max_promotions?: number;
  max_home_banners?: number;
  max_firm_banners?: number;
}

export type SupportMethod = "instapay" | "vodafone_cash";

/** One payment request (backend docs/supporters-api.md). `plan` is a copy from when it was sent. */
export interface SupporterRequest {
  id: number;
  status: "pending" | "approved" | "rejected";
  plan: SupporterPlan;
  payment_method: SupportMethod;
  transaction_number: string;
  rejection_reason: string | null;
  reviewed_at: string | null;
  /** Set when a super admin ended the plan early. */
  ended_at: string | null;
  end_reason: string | null;
  created_at: string;
}

/** One person on `GET /articles/:id/reactions`, newest first. */
export interface ReactionEntry {
  kind: ReactionKind;
  created_at: string;
  user: PublicUser;
}

/** One story (docs/stories-api.md). */
export interface Story {
  id: number;
  text: string;
  /** A name from `lib/stories/backgrounds`; a newer server may send one this build doesn't know. */
  background: string;
  image_url: string | null;
  /** A small copy for the preview card. Missing on an older server. */
  thumb_url?: string | null;
  created_at: string;
  expires_at: string;
  can?: Partial<{ destroy: boolean; report: boolean }>;
}

/** One author's active stories, oldest first. */
export interface StoryGroup {
  author: PublicUser;
  stories: Story[];
}

export interface StoriesMeta {
  can_post: boolean;
  /** When the signed-in user may post again (ISO 8601), 24 hours after their last story. */
  next_post_at: string | null;
  /** What to ask the next page with; null on the last one, missing on a server without pages. */
  next_cursor?: number | null;
}

/** `GET /stories`: authors newest first, in pages. The user's own stories are on the first page only. */
export interface StoriesFeed {
  data: StoryGroup[];
  meta: StoriesMeta;
}

export type StoryReportReason = "inappropriate" | "harassment" | "spam" | "false_info" | "other";

/** `GET /users/:id` (`PublicUserSerializer.render`): the card plus the public profile page's numbers. */
export interface PublicUserProfile extends PublicUser {
  /** When the account was made (a timestamp). */
  joined_at: string;
  /** Live firms only. */
  firms_count: number;
  /** Published articles only. */
  articles_count: number;
  /** Visible listings. Missing on an older server, which also ignores `listings?owner_id=`. */
  listings_count?: number;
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
  /** True hides the supporter look; every other benefit stays. */
  supporter_hidden?: boolean;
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

/** GET home_banners: «الإعلانات الرئيسية» at the top of Home (`HomeBannerSerializer`). */
export interface HomeBanner {
  id: number;
  title: string;
  description: string | null;
  /** Relative to the API host (assetUrl()). The server requires an image; it is also the video's poster. */
  image_url: string | null;
  /** MP4, optional and relative; missing on older API versions. */
  video_url?: string | null;
  /** https://… link, or firm:12 / article:5 / listing:7 / category:3 / food / food:<slug>; null = not tappable. */
  destination: string | null;
  position?: number;
  /** A supporter's banner, shown with «إعلان». Missing on older API versions. */
  sponsored?: boolean;
}

/** GET /home (backend Home::Feed): every Home section in one call. */
export interface HomeDto {
  /** The caller; null for guests. The only per-caller part of the answer. */
  user: HomeUser | null;
  categories: Category[];
  latest_news: HomeNews;
  new_in_market: HomeListing[];
  featured_businesses: Firm[];
  /** Home shortcuts. Android's Home card reads the full directory (GET emergency_numbers) instead. */
  emergency_numbers: HomeEmergencyNumber[];
}

export interface HomeUser {
  id: number;
  first_name: string;
  avatar_initial: string | null;
  avatar_url: string | null;
  unread_notifications_count: number;
}

/** The newest article in full, then the next ones short. */
export interface HomeNews {
  featured: Article | null;
  items: HomeArticle[];
}

export interface HomeArticle {
  id: number;
  /** "" without one: lead with the excerpt. */
  title: string;
  kind: ArticleKind;
  type_label?: string | null;
  excerpt?: string | null;
  cover_url?: string | null;
  published_at: string | null;
  author?: PublicUser | null;
  comments_count?: number;
}

export interface HomeListing {
  id: number;
  title: string;
  cover_thumb_url: string | null;
  price: number | null;
  price_type: string;
  price_text?: string | null;
  created_at: string | null;
}

export interface HomeEmergencyNumber {
  id: number;
  name: string;
  number: string;
  icon?: string | null;
  home_label?: string | null;
}

export type FirmStatus = "pending" | "active" | "suspended";

/** What the server lets the caller do with a record. A UI hint: the policy decides every request. */
export interface FirmCan {
  update: boolean;
  destroy: boolean;
  moderate: boolean;
  review: boolean;
  /** Signed in. Android does not read it: the heart shows to everyone and prompts guests. */
  favorite: boolean;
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
  /** Green check granted by super admins; missing on an older API = not verified. */
  verified?: boolean;
  /** First in its category as an ad; only on category-filtered lists. */
  advertised?: boolean;
  /** The signed-in user saved it (false for guests). The engagement store overlays this run's changes. */
  is_favorite?: boolean;
  can?: Partial<FirmCan>;
  /** Up to five photos; the first is the card's cover. Missing on older API versions. */
  attachments?: Attachment[];
  /** The cover photo when the server sends it directly (GET /home featured businesses). */
  cover_url?: string | null;
  /** Open right now in Cairo time; null when the hours are unknown. Missing on older API versions. */
  is_open_now?: boolean | null;
  /** The server's «مفتوح · بيقفل ١٠ م» line, worked out from the hours (or the owner's note). */
  status_text?: string | null;
  /** Open around the clock (the owner said so); `hours` is then usually empty. */
  is_24h?: boolean;
  /** The owner's note on the hours ("بالحجز المسبق"). */
  hours_note?: string | null;
  /** Weekly opening periods, Saturday first; empty when the firm set none. */
  hours?: FirmHour[];
  /** The linked food delivery restaurant; null without one, missing on older API versions. */
  food_restaurant_slug?: string | null;
}

/** One opening period (or a closed day) of a firm. Days count 0 Saturday … 6 Friday; times "HH:MM". */
export interface FirmHour {
  day_of_week: number;
  is_closed?: boolean;
  opens_at?: string | null;
  closes_at?: string | null;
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
  /** Opening hours: sent only when the owner set them or the firm had them (`hours: []` clears). */
  is_24h?: boolean;
  hours_note?: string | null;
  hours?: FirmHour[];
}

/** An image of a firm or an article; `url` is relative to the API host (assetUrl()). */
export interface Attachment {
  id: number;
  url: string;
  content_type?: string | null;
  /** Pixels as displayed; both null (or absent) when unknown. */
  width?: number | null;
  height?: number | null;
}

/** The app writes `news` or `deaths`; older posts can still be `article` / `announcement`. */
export type ArticleKind = "news" | "deaths" | "article" | "announcement";
export type ReviewStatus = "pending" | "approved" | "rejected";

export interface Article {
  id: number;
  /** "" when the author wrote none (optional titles): show displayTitle() where one line is needed. */
  title: string;
  body: string;
  kind: ArticleKind;
  published_at: string | null;
  review_status: ReviewStatus;
  rejection_reason: string | null;
  created_at?: string;
  /** null: the account was deleted since. */
  author: PublicUser | null;
  /** Photos in upload order; the first is the cover. Missing on older API versions. */
  attachments?: Attachment[];
  /** Count per kind; kinds nobody chose are left out. */
  reactions?: Partial<Record<ReactionKind, number>>;
  reactions_count?: number;
  /** The signed-in user's reaction (null for guests). The engagement store overlays this run's changes. */
  my_reaction?: ReactionKind | null;
  comments_count?: number;
  /** `react` / `comment`: signed in and the article published (or a super admin); false for guests. */
  can?: {
    update?: boolean;
    destroy?: boolean;
    review?: boolean;
    favorite?: boolean;
    react?: boolean;
    comment?: boolean;
  };
}

/** The keys are a contract with the server (Reaction.kinds): like, love, pray. */
export type ReactionKind = "like" | "love" | "pray";

/** PUT/DELETE articles/:id/reaction → { data: ReactionState } */
export interface ReactionState {
  article_id: number;
  reactions: Partial<Record<ReactionKind, number>>;
  reactions_count: number;
  my_reaction: ReactionKind | null;
}

/** A comment under an article (CommentSerializer); oldest first, 30 a page. */
export interface Comment {
  id: number;
  body: string;
  /** null: the account was deleted since. */
  author: PublicUser | null;
  created_at: string;
  /** Changed after it was written. */
  edited: boolean;
  /** update: its author or a super admin; destroy: its author or a reviewer. */
  can?: { update?: boolean; destroy?: boolean };
  commentable_type?: string;
  commentable_id?: number;
}

export interface ArticleInput {
  title: string;
  body: string;
  kind: ArticleKind;
  /** Sent on create only (publish now); an edit leaves it out so the server keeps its own. */
  published_at?: string | null;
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

// Emergency directory (GET emergency_numbers). Same shape as the backend's EmergencyNumberSerializer.
export interface EmergencyNumberDto {
  id: number;
  name: string;
  number: string;
  alternative_number: string | null;
  /** A key of the backend's EmergencyNumber::ICONS; anything unknown is shown as a phone. */
  icon: string | null;
  /** Keys of the backend's EmergencyNumber::TAGS (the filters). */
  tags: string[];
  show_on_home: boolean;
  home_label: string | null;
}

export interface EmergencyCategoryDto {
  key: string;
  name: string;
  numbers: EmergencyNumberDto[];
}

export interface EmergencyFilterDto {
  key: string;
  name: string;
}

export interface EmergencyDirectoryDto {
  categories: EmergencyCategoryDto[];
  filters: EmergencyFilterDto[];
}

/** POST/DELETE <kind>s/:id/favorite → { data: FavoriteToggle } */
export interface FavoriteToggle {
  firm_id?: number;
  listing_id?: number;
  article_id?: number;
  is_favorite: boolean;
}

// Marketplace (docs/marketplace-api.md; MarketListingSerializer, MarketListingDetailsSerializer).
export type ListingStatus = "pending" | "active" | "rejected" | "sold" | "expired" | "rented";
export type PriceType = "fixed" | "negotiable" | "free";
export type ListingCondition = "new" | "like_new" | "used";
export type ReportReason = "fraud" | "prohibited" | "wrong_info" | "duplicate" | "other";

export interface ListingCategory {
  id: number;
  name: string;
  /** phones, appliances, furniture, vehicles, livestock, agriculture, clothes, other */
  icon: string | null;
  position: number;
  /** "real_estate" for عقارات وأراضي, its sub-types' keys (flat, farm_land…); null elsewhere. */
  key?: string | null;
  parent_id?: number | null;
  /** Photos a listing here takes (10 for real estate, 5 elsewhere). */
  max_images?: number;
  /** A listing sits in one of these, never in the parent (docs/real-estate-api.md). */
  sub_types?: ListingCategory[];
}

// Real estate (docs/real-estate-api.md). The fields are null outside the section.
export type DealType = "sale" | "rent";
export type RentPeriod = "monthly" | "yearly" | "season";
export type AdvertiserType = "owner" | "broker";
export type PriceUnit = "total" | "per_m2" | "per_qirat" | "per_feddan_year" | "per_month";
export type AttributeValue = string | number | boolean | string[];

export interface RealEstateFields {
  sub_type?: string | null;
  deal_type?: DealType | null;
  rent_period?: RentPeriod | null;
  advertiser_type?: AdvertiserType | null;
  price_unit?: PriceUnit | null;
  location_area?: string | null;
  is_inspected?: boolean;
  /** The whole price in pounds (per unit × area); the price itself elsewhere. */
  total_price?: number | null;
  /** Ready to show, in Arabic: «٣٠٠٬٠٠٠ ج للقيراط · إجمالي ٣٫٦ مليون». */
  price_text?: string | null;
  area_display?: string[];
  /** 3 to 5 chips for the card. */
  facts?: string[];
}

export interface Option<T = string> {
  value: T;
  label: string;
}

/** One field of a category's listing form (GET /listing_categories/:id/attributes). */
export interface AttributeDefinition {
  key: string;
  type: "number" | "enum" | "multi_enum" | "text" | "bool";
  label: string;
  unit: string | null;
  required: boolean;
  sort_order: number;
  options: Option[] | null;
  min: number | null;
  max: number | null;
  integer: boolean | null;
  /** Only for this deal (deposit: rent). */
  deal_type: DealType | null;
}

export interface CategoryForm {
  category: ListingCategory;
  attributes: AttributeDefinition[];
  real_estate: boolean;
  deal_types: Option<DealType>[];
  rent_periods: Option<RentPeriod>[];
  advertiser_types: Option<AdvertiserType>[];
  price_units: Partial<Record<DealType, Option<PriceUnit>[]>>;
  listing_days: number;
}

/** Photo paths are relative to the API host: pass them through assetUrl(). */
export interface ListingImage {
  id: number;
  position: number;
  url: string;
  thumb_url: string;
  /** Size of the image at `url`. */
  width?: number | null;
  height?: number | null;
}

/** A listing in the market's lists (browse, favorites). Never carries the seller's phone. */
export interface Listing extends RealEstateFields {
  id: number;
  /** "" without one: show listingTitle() instead. */
  title: string;
  /** Whole pounds; null exactly when price_type is "free". */
  price: number | null;
  price_type: PriceType;
  condition: ListingCondition | null;
  cover_thumb_url: string | null;
  category: { id: number; name: string; icon: string | null; key?: string | null; parent_id?: number | null };
  location_note: string | null;
  created_at: string;
  is_favorite: boolean;
}

/** GET /listings/:id. The owner may open their own listing in any status; others only active ones. */
export interface ListingDetails extends Listing {
  description: string | null;
  status: ListingStatus;
  expires_at: string | null;
  images: ListingImage[];
  /** Kept for old servers; `can` decides when present. */
  mine: boolean;
  can?: Partial<{ update: boolean; destroy: boolean; favorite: boolean; report: boolean; review: boolean }>;
  seller: {
    id: number;
    first_name: string | null;
    verified: boolean;
    badge?: string | null;
    supporter?: PublicSupporter | null;
    member_since: string | null;
    active_listings_count: number;
  } | null;
  /** Signed-in users only; null for guests. */
  contact: { phone: string; whatsapp_link: string } | null;
  /** Real estate: the raw values, and the rows to show in the form's order. */
  attributes?: Record<string, AttributeValue>;
  attribute_rows?: { key: string; label: string; value: AttributeValue; text: string }[];
  rented_at?: string | null;
}

export interface ListingFilters {
  q?: string;
  categoryId?: number | null;
  condition?: ListingCondition;
  priceType?: PriceType;
  minPrice?: number;
  maxPrice?: number;
  /** Best match with `q`, newest without. */
  sort?: "relevance" | "newest" | "price_asc" | "price_desc";
  /** Real estate: sale or rent. */
  dealType?: DealType;
  /**
   * Any other GET /listings filters, sent as they are: a saved search's (`rooms`, `furnishing`…), which
   * may come from the Android app's filter sheet. A named field above wins over the same key here.
   */
  extra?: Record<string, string | number>;
  page?: number;
  perPage?: number;
}

/** A category as wanted requests and saved searches carry it. */
export interface CategoryRef {
  id: number;
  name: string;
  icon: string | null;
  key?: string | null;
  parent_id?: number | null;
}

// طلبات الشراء والإيجار (docs/real-estate-api.md, "wanted requests").
export type WantedDeal = "buy" | "rent";
export type WantedStatus = "pending" | "active" | "rejected" | "closed" | "expired";
export type AreaUnit = "m2" | "qirat";

/** A wanted request (WantedRequestSerializer). Never carries the requester's phone. */
export interface WantedRequest {
  id: number;
  title: string;
  details: string | null;
  deal_type: WantedDeal;
  category: CategoryRef;
  sub_type: string | null;
  budget_max: number | null;
  area_min_m2: number | null;
  area_max_m2: number | null;
  attributes: Record<string, AttributeValue>;
  /** Ready to show, in Arabic: «من ٩٠ لـ ١٤٠ م²», «أوضتين»… */
  facts: string[];
  status: WantedStatus;
  rejection_reason: string | null;
  created_at: string;
  approved_at: string | null;
  expires_at: string | null;
  closed_at: string | null;
  mine: boolean;
  can?: Partial<{ close: boolean; contact: boolean; review: boolean }>;
}

/** POST /wanted_requests. Empty optional fields are left out. */
export interface WantedInput {
  categoryId: number;
  dealType: WantedDeal;
  title: string;
  details: string;
  budgetMax: number | null;
  areaMin: number | null;
  areaMax: number | null;
  areaUnit: AreaUnit;
  attributes: Record<string, string>;
}

/** GET /wanted_requests/:id/contact: `whatsapp_link` already carries the message. */
export interface WantedContact {
  phone: string;
  whatsapp_link: string;
  message: string;
  first_name: string | null;
}

// نبهني (docs/real-estate-api.md, "saved searches").
export interface SavedSearch {
  id: number;
  label: string;
  /** «٢–٣ أوض · لحد ٢٬٥٠٠ ج»; may be empty. */
  summary: string;
  category: CategoryRef;
  /** The GET /listings filters, values as strings. */
  filters: Record<string, string>;
  is_enabled: boolean;
  /** Matching listings approved since it was last opened. */
  new_matches_count: number;
  last_opened_at: string | null;
  last_notified_at: string | null;
  created_at: string;
}

/** A listing as its owner sees it (ListingSerializer): create, edit and My listings. */
export interface MyListing extends RealEstateFields {
  id: number;
  /** "" without one. */
  title: string;
  description: string | null;
  price: number | null;
  price_type: PriceType;
  condition: ListingCondition | null;
  location_note: string | null;
  status: ListingStatus;
  rejection_reason: string | null;
  category: { id: number; name: string; icon: string | null };
  cover_thumb_url: string | null;
  images: ListingImage[];
  approved_at: string | null;
  expires_at: string | null;
  /** Whole days left in the market for an active listing; null otherwise. */
  days_left: number | null;
  sold_at: string | null;
  rented_at?: string | null;
  attributes?: Record<string, AttributeValue>;
  created_at: string;
  updated_at: string | null;
  can?: Partial<{ update: boolean; destroy: boolean }>;
}

/** The fields of create / edit (`listing[...]` multipart parts). `price` is null for a free item. */
export interface ListingInput {
  title: string;
  categoryId: number;
  condition: ListingCondition;
  priceType: PriceType;
  price: number | null;
  description: string;
  locationNote: string;
  /** Real estate only (a sub-type was picked); the condition is not sent then. */
  realEstate?: {
    dealType: DealType;
    rentPeriod: RentPeriod | null;
    advertiserType: AdvertiserType;
    priceUnit: PriceUnit;
    locationArea: string;
    attributes: Record<string, AttributeValue | null>;
  } | null;
}

/** One `images[]` part, in order: the id of a photo the listing keeps, or a new picture. */
export type ListingPhotoPart = number | Blob;
// Food ordering: DorfSys's public shapes (Android data/food/FoodDtos.kt, backend docs/food-ordering.md).
// DorfSys is another company's server: no { data } envelope, each route answers its own object.
// Money is in piasters (cents). lib/food/dorfsys.ts fills the defaults Android's DTOs have.

/** A restaurant's public food average of the last 90 days (dorfsys#418), from 5 ratings. */
export interface FoodRestaurantRating {
  average: number;
  count: number;
}

/** A customer's rating of one order (dorfsys#417). `delivery` is null when not given, and for pickup. */
export interface FoodRating {
  food: number;
  delivery: number | null;
  /** Reason codes. DorfSys may add more later: lib/food/rating.ts shows only the ones it knows. */
  tags: string[];
  comment: string;
}

/** One opening period of a day, in Cairo time ("HH:MM"). A close earlier than the open runs past midnight. */
export interface FoodTimeRange {
  open: string;
  close: string;
}

/** A weekday (sat, sun, mon, tue, wed, thu, fri) to its periods. A missing or empty day is closed. */
export type FoodOpeningHours = Record<string, FoodTimeRange[] | null | undefined>;

/** How the customer gets the order. DorfSys may add more later: lib/food/orderType.ts drops those. */
export type FoodOrderType = "delivery" | "pickup";

/** How the customer pays. DorfSys may add more later: lib/food/payment.ts drops those. */
export type FoodPaymentMethod = "cash" | "instapay" | "vodafone_cash";

/** `transfer_to`: the InstaPay address or phone (+20…) the money goes to; null for cash. */
export interface FoodPaymentOption {
  method: FoodPaymentMethod;
  transfer_to: string | null;
}

/** GET aghour/restaurants (each item). */
export interface FoodRestaurant {
  slug: string;
  /** Null: too few ratings to show. Missing: unknown (rating is off, or an older DorfSys). */
  rating?: FoodRestaurantRating | null;
  name: string;
  name_ar: string | null;
  logo_url: string | null;
  address: string | null;
  open_now: boolean;
  accepting_orders: boolean;
  delivery_fee_cents: number;
  service_fee_cents: number;
  /** Null when DorfSys does not know the hours. */
  opening_hours: FoodOpeningHours | null;
  /** The ways to order, only those this version knows. Null when DorfSys sends none: delivery only. */
  order_types: FoodOrderType[] | null;
  /** The ways to pay, only those this version knows. Null when DorfSys sends none: cash, as before. */
  payment_methods: FoodPaymentOption[] | null;
  /** The number to call about an order. */
  contact_phone: string | null;
}

/** GET aghour/restaurants/{slug}/menu: only what can be ordered right now is listed. */
export interface FoodMenu {
  /** As on FoodRestaurant. */
  rating?: FoodRestaurantRating | null;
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
  /** Only for a restaurant that sends `order_types`; without it DorfSys takes the order as delivery. */
  order_type?: FoodOrderType;
  /** The address and pin go up for delivery only. */
  delivery_address?: string;
  delivery_lat?: number | null;
  delivery_lng?: number | null;
  notes: string;
  /** Only for a restaurant that sends `payment_methods`; without it DorfSys takes the order as cash. */
  payment_method?: FoodPaymentMethod;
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
  /** Whether rating it, or changing the rating, would be taken now. Missing: no. */
  can_rate?: boolean;
  /** What the customer already said, if anything. */
  rating?: FoodRating | null;
  tracking_token: string;
  restaurant_slug: string;
  restaurant_name: string;
  status: FoodOrderStatus;
  cancel_reason: string | null;
  total_cents: number;
  created_at: string | null;
  /** Null from a DorfSys without pickup: a delivery order. */
  order_type: FoodOrderType | null;
}

/** GET aghour/me/orders: 20 a page, newest first; `next_before` is the next page's cursor, null at the end. */
export interface FoodMyOrders {
  orders: FoodOrderSummary[];
  next_before: string | null;
  /** Delivered orders still unrated, on every page. Left out while rating is off (a guest has no list). */
  to_rate_count?: number;
}

/** The ids are what ordering the same again needs: null once the item, size or extra left the menu. */
export interface FoodOrderLine {
  menu_item_id: number | null;
  name: string;
  quantity: number;
  unit_price_cents: number;
  variant: { id: number | null; name: string; name_ar: string } | null;
  options: { menu_option_id: number | null; group_name: string; name: string; price_delta_cents: number }[];
}

/**
 * GET aghour/orders/{token} (the user's own orders only) and the answer of POST aghour/orders/{token}/cancel.
 * `steps`: when the order reached each status, null when it has not. The delivery address and pin come
 * only from the aghour route.
 */
export interface FoodOrder {
  /** Whether rating it, or changing the rating, would be taken now. Missing: no. */
  can_rate?: boolean;
  /** What the customer already said, if anything. */
  rating?: FoodRating | null;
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
  /** Null from a DorfSys without pickup: a delivery order. */
  order_type: FoodOrderType | null;
  /** When the restaurant expects a pickup order it is preparing to be ready. It can change. */
  estimated_ready_at: string | null;
  /** Null from a DorfSys without payment methods (cash), or for a method this version doesn't know. */
  payment_method: FoodPaymentMethod | null;
  /** Where to send the transfer, and how much: the total without the delivery fee. */
  transfer_to: string | null;
  transfer_cents: number;
  /** When the restaurant said the transfer arrived. */
  payment_received_at: string | null;
  /** What is left to pay in cash. */
  cash_due_cents: number;
  /** Where the restaurant is. Null without a pin, or from a DorfSys that doesn't send it. */
  restaurant: FoodPlace | null;
  /** When a delivery should arrive; null for pickup and whenever DorfSys has nothing to base it on. */
  estimated_arrival: FoodArrival | null;
}

export interface FoodPlace {
  lat: number;
  lng: number;
}

/** The likely time, and the window to promise: an estimate that moves. */
export interface FoodArrival {
  at: string;
  from: string;
  to: string;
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
  /** The way ahead along the streets; empty when there is no line to draw (never a straight one). */
  route: FoodPlace[];
  route_distance_m: number | null;
  /** As on the order, and fresher. */
  estimated_arrival: FoodArrival | null;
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
