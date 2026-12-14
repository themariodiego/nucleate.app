import { connectorStatusSchema, type ConnectorStatus } from '@nucleate/shared/connector';
import { ask } from '../api';

/** Reads the signed-in member’s Claude connector status in one chapter. */
export async function readConnectorStatus(
  chapter: string,
  member: string,
): Promise<ConnectorStatus> {
  const response = await ask(`/api/c/${chapter}/connector/approvals`, 'GET', undefined, {
    'X-Expected-Member': member,
  });
  return connectorStatusSchema.parse(await response.json());
}

/** Revokes the signed-in member’s Claude connector approvals in one chapter. */
export async function disconnectConnector(chapter: string, member: string): Promise<void> {
  await ask(`/api/c/${chapter}/connector/approvals`, 'DELETE', undefined, {
    'X-Expected-Member': member,
  });
}
