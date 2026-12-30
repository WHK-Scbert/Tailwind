// Shapes shared by the alert notifier and the Radar page's client components. No server imports.

/** One alert that has just fired, as it goes into an email or a push message. */
export interface FiredAlert {
  id: number;
  userId: number;
  ticker: string;
  direction: "above" | "below";
  level: number;
  price: number;
  note: string | null;
}

/** What the Radar page shows and edits under "Notifications". */
export interface NotifySettingsView {
  email: boolean;
  push: boolean;
  /** Where email goes: the account's sign-in address. */
  address: string | null;
  /** False when the site has no email service set up (RESEND_API_KEY). */
  emailReady: boolean;
  /** The VAPID public key browsers need to subscribe, or null when push is not set up. */
  pushKey: string | null;
  /** Browsers on this account that receive push messages. */
  pushDevices: number;
}
