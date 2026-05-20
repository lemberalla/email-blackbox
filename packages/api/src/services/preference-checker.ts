import type { SendGridMailSendRequest, INotificationStore } from '@notification-service/shared';

export interface PreferenceCheckResult {
  modifiedRequest: SendGridMailSendRequest;
  filteredRecipients: string[];
  allFiltered: boolean;
}

export class PreferenceChecker {
  constructor(private store: INotificationStore) {}

  async check(request: SendGridMailSendRequest): Promise<PreferenceCheckResult> {
    const filteredRecipients: string[] = [];
    const modifiedPersonalizations = [];

    for (const personalization of request.personalizations) {
      const filteredTo = [];

      for (const recipient of personalization.to) {
        const pref = await this.store.getPreference(recipient.email);
        if (pref?.optedOut) {
          filteredRecipients.push(recipient.email);
        } else {
          filteredTo.push(recipient);
        }
      }

      if (filteredTo.length > 0) {
        modifiedPersonalizations.push({ ...personalization, to: filteredTo });
      }
    }

    return {
      modifiedRequest: { ...request, personalizations: modifiedPersonalizations },
      filteredRecipients,
      allFiltered: modifiedPersonalizations.length === 0,
    };
  }
}
