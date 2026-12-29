export type DesktopPreferences = {
  trayEnabled: boolean;
  minimizeToTray: boolean;
  closeToTray: boolean;
};

export type CinnyDesktop = {
  getPreferences(): Promise<DesktopPreferences>;
  setPreferences(preferences: DesktopPreferences): Promise<DesktopPreferences>;
  showWindow(): Promise<void>;
};

declare global {
  interface Window {
    cinnyDesktop?: CinnyDesktop;
  }
}
