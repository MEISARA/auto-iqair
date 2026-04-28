export interface TelegramConfig {
  botToken: string;
  chatId: string;
}

export interface AppConfig {
  iqair: {
    lat: string;
    lng: string;
    zoomLevel: number;
    stationUrl?: string | undefined;
    fallbackLocationName: string;
  };
  telegram: TelegramConfig;
  cronSchedules: string[];
  rawSchedules: string[];
  cronTimezone: string;
  port: string | number;
  logLevel: string;
}
