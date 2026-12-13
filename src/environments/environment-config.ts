export interface EnvironmentConfig {
  readonly production: boolean;
  readonly name: string;
  readonly apiUrl: string;
  readonly telemetryUrl: string | null;
}
