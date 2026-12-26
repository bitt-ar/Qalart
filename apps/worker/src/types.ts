export interface WorkerEnv {
  DB: D1Database;
  PUBLIC_BASE_URL: string;
  FIREBASE_PROJECT_ID: string;
  HMAC_SECRET?: string;
  HMAC_SECRET_PREV?: string;
}

export interface StoreRow {
  id: string;
  owner_uid: string;
  display_name: string;
  specialty: string;
  locale: string;
  currency: string;
  queue_mode: string;
  theme_mode: string;
  sub_queue_picker_enabled: number;
  allow_guest_orders: number;
  printer_ip: string | null;
  printer_port: number;
  receipt_footer: string;
  created_at_ms: number;
  updated_at_ms: number;
}
