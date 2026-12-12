import {
  releaseEmailPreviewSchema,
  releasePreferenceSchema,
  releaseRefusalSchema,
  releasesListSchema,
  sendReleaseEmailResultSchema,
  type ReleaseEmailPreview,
  type ReleasePreference,
  type ReleaseRefusal,
  type ReleasesList,
  type SendReleaseEmailResult,
} from '@nucleate/shared/releases';
import { ask, conflictOf } from '../api';

/** Loads the chapter's What's new releases, member opt-in flag, and (for leads) send history. */
export async function readReleases(
  chapter: string,
  expectedMember: string,
): Promise<{ memberId: string; data: ReleasesList }> {
  const response = await ask(`/api/c/${chapter}/releases`, 'GET', undefined, {
    'X-Expected-Member': expectedMember,
  });
  return { memberId: expectedMember, data: releasesListSchema.parse(await response.json()) };
}

/** Reads the signed-in member's release notes email preference (default OFF). */
export async function readReleasePreference(
  chapter: string,
  expectedMember: string,
): Promise<ReleasePreference> {
  const response = await ask(`/api/c/${chapter}/releases/preference`, 'GET', undefined, {
    'X-Expected-Member': expectedMember,
  });
  return releasePreferenceSchema.parse(await response.json());
}

/** Updates the signed-in member's release notes email opt-in preference. */
export async function saveReleasePreference(
  chapter: string,
  optedIn: boolean,
  expectedMember: string,
): Promise<ReleasePreference> {
  const response = await ask(
    `/api/c/${chapter}/releases/preference`,
    'PUT',
    { optedIn },
    { 'X-Expected-Member': expectedMember },
  );
  return releasePreferenceSchema.parse(await response.json());
}

/** Loads the lead-only preview for a release email (subject, body, and recipient count). */
export async function previewReleaseEmail(
  chapter: string,
  version: string,
  expectedMember: string,
): Promise<ReleaseEmailPreview> {
  const response = await ask(
    `/api/c/${chapter}/releases/${encodeURIComponent(version)}/preview`,
    'GET',
    undefined,
    { 'X-Expected-Member': expectedMember },
  );
  return releaseEmailPreviewSchema.parse(await response.json());
}

/** Sends a previewed release notes email to active opted-in members in the chapter (lead-only). */
export async function sendReleaseEmail(
  chapter: string,
  version: string,
  expectedMember: string,
): Promise<SendReleaseEmailResult | ReleaseRefusal> {
  try {
    const response = await ask(
      `/api/c/${chapter}/releases/${encodeURIComponent(version)}/send`,
      'POST',
      { previewed: true },
      { 'X-Expected-Member': expectedMember },
    );
    return sendReleaseEmailResultSchema.parse(await response.json());
  } catch (error) {
    const conflict = conflictOf(error);
    if (!conflict) throw error;
    return releaseRefusalSchema.parse(await conflict.json());
  }
}
