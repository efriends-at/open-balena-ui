/** Whether a service of openBalena answers, as this app's server reports it to the dashboard. */
export interface ServiceStatus {
  name: string;
  ok: boolean;
  /** time until the answer */
  ms: number;
}
