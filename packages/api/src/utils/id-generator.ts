import { v4 as uuidv4 } from 'uuid';

export function generateSendId(): string {
  return `ns_${uuidv4().replace(/-/g, '')}`;
}

export function generateEventId(): string {
  return `evt_${uuidv4().replace(/-/g, '')}`;
}
