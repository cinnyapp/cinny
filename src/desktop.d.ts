export type DesktopPreferences = {
  trayEnabled: boolean;
  minimizeToTray: boolean;
  closeToTray: boolean;
};

export type TitleBarColors = {
  background: string;
  foreground: string;
};

export type CinnyDesktop = {
  getPreferences(): Promise<DesktopPreferences>;
  setPreferences(preferences: DesktopPreferences): Promise<DesktopPreferences>;
  showWindow(): Promise<void>;
  setTitleBarColors(colors: TitleBarColors): Promise<void>;
};

declare global {
  interface Window {
    cinnyDesktop?: CinnyDesktop;
  }
}
