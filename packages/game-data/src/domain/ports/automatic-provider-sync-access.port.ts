/**
 * Whether the organization's plan lets the cron enqueue syncs on its behalf (ADR-0025),
 * implemented by the deployable. Requests made by a person stay subject only to the quota.
 */
export interface AutomaticProviderSyncAccessPort {
  allowsAutomaticSync(organizationId: string): Promise<boolean>;
}
