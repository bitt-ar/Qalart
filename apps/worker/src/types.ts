export interface WorkerEnv {
  DB: D1Database;
  PUBLIC_BASE_URL: string;
  ORACLE_DISPATCH_URL?: string;
  FIREBASE_PROJECT_ID: string;
  HMAC_SECRET?: string;
  HMAC_SECRET_PREV?: string;
  FCM_SERVICE_ACCOUNT_JSON?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
}

export interface OperatorDeviceRow {
  id: string;
  store_id: string;
  operator_uid: string;
  caller_identity: string;
  fcm_token: string | null;
  platform: string;
  locale: string;
  alarm_mode?: number;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface StoreRow {
  id: string;
  owner_uid: string;
  owner_email?: string | null;
  display_name: string;
  specialty: string;
  phone: string;
  address: string;
  opening_hours: string;
  locale: string;
  currency: string;
  queue_mode: string;
  theme_mode: string;
  sub_queue_picker_enabled: number;
  allow_guest_orders: number;
  allow_join_without_ordering?: number;
  printer_ip: string | null;
  printer_port: number;
  receipt_footer: string;
  monthly_goal_minor?: number | null;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface PublicStoreRow {
  id: string;
  display_name: string;
  specialty: string;
  locale: string;
  currency: string;
  opening_hours: string;
  queue_mode: string;
  sub_queue_picker_enabled: number;
  allow_guest_orders: number;
  allow_join_without_ordering?: number;
}

export interface QueueBanRow {
  queue_id: string;
  guest_device_id: string;
  sub_queue_id: string | null;
  sub_queue_name: string;
  guest_name: string;
  ticket_code: string;
  reason: string;
  banned_by_uid: string;
  created_at: number;
}

export interface QueueRow {
  id: string;
  operator_id: string;
  team_id: string | null;
  name: string;
  code: string;
  invite_token: string;
  status: string;
  capacity: number | null;
  version: number;
  next_ticket_seq: number;
  now_serving_seq: number;
  created_at: number;
  closed_at: number | null;
  waiting_count?: number;
  serving_count?: number;
}

export interface PublicQueueRow {
  id: string;
  name: string;
  code: string;
  status: string;
  capacity: number | null;
  version: number;
  now_serving_seq: number;
  created_at: number;
  sub_queue_picker_enabled?: number;
}

export interface SubQueueRow {
  id: string;
  queue_id: string;
  operator_id: string;
  name: string;
  code: string;
  capacity: number | null;
  manual_release: number;
  availability: string;
  deleted_at: number | null;
  created_at: number;
  updated_at: number;
  active_count?: number;
  waiting_count?: number;
}

export interface PublicSubQueueRow {
  id: string;
  queue_id: string;
  name: string;
  code: string;
  capacity: number | null;
  manual_release: number;
  availability: string;
  created_at: number;
  active_count?: number;
}

export interface TicketRow {
  id: string;
  queue_id: string;
  sub_queue_id: string | null;
  ticket_seq: number;
  event_seq: number;
  code: string;
  status: string;
  guest_device_id: string;
  guest_name: string;
  locale: string;
  fcm_token: string | null;
  alarm_mode: number;
  called_by_identity: string | null;
  order_json: string | null;
  pending_change_json: string | null;
  order_total: number;
  order_cost_minor: number | null;
  costed_sales_minor: number;
  created_at: number;
  called_at: number | null;
  en_route_at: number | null;
  completed_at: number | null;
  cancelled_at: number | null;
  sort_order: number;
  no_show_count?: number;
}

export interface CatalogCategoryRow {
  id: string;
  operator_id: string;
  name: string;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

export interface CatalogItemRow {
  id: string;
  operator_id: string;
  category_id: string;
  name: string;
  description: string;
  price: number;
  cost_price: number | null;
  track_stock: number;
  stock: number | null;
  low_stock_threshold: number | null;
  is_available: number;
  variants_json: string;
  image_path: string | null;
  food_art: string | null;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

export interface PublicCatalogItemRow {
  id: string;
  operator_id: string;
  category_id: string;
  name: string;
  description: string;
  price: number;
  track_stock: number;
  stock: number | null;
  is_available: number;
  variants_json: string;
  image_path: string | null;
  food_art: string | null;
  sort_order: number;
}

export interface TeamRow {
  id: string;
  owner_uid: string;
  name: string;
  description: string;
  logo_key: string;
  created_at: number;
  updated_at: number;
  role?: string;
  member_count?: number;
  owner_name?: string | null;
  can_edit_orders?: number;
  can_remove_guests?: number;
  can_manage_queue?: number;
  can_manage_sub_queues?: number;
  can_add_guests?: number;
}

export interface TeamMemberRow {
  team_id: string;
  member_uid: string;
  email: string;
  display_name: string;
  caller_identity: string;
  role: string;
  joined_at: number;
  can_edit_orders?: number;
  can_remove_guests?: number;
  can_manage_queue?: number;
  can_manage_sub_queues?: number;
  can_add_guests?: number;
}

export interface TeamInvitationRow {
  id: string;
  team_id: string;
  inviter_uid: string;
  invitee_email: string;
  role: string;
  status: string;
  created_at: number;
  responded_at: number | null;
  team_name?: string;
  team_description?: string;
  team_logo_key?: string;
  owner_name?: string | null;
  member_count?: number;
  active_queue_code?: string | null;
}

export interface BurdenCustomCategoryRow {
  id: string;
  operator_id: string;
  name: string;
  created_at: number;
}

export interface BurdenRow {
  id: string;
  operator_id: string;
  kind: string;
  category_key: string;
  title: string;
  amount_minor: number;
  quantity: number | null;
  unit_price_minor: number | null;
  catalog_item_id: string | null;
  is_fixed_monthly: number;
  incurred_at: number;
  note: string;
  preset_id: string | null;
  created_at: number;
}

export interface BurdenPresetRow {
  id: string;
  operator_id: string;
  kind: string;
  category_key: string;
  title: string;
  amount_minor: number;
  quantity: number | null;
  unit_price_minor: number | null;
  catalog_item_id: string | null;
  is_fixed_monthly: number;
  due_day: number | null;
  last_confirmed_month: string | null;
  last_dismissed_month: string | null;
  note: string;
  created_at: number;
  updated_at: number;
}
