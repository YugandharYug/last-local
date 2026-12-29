import crypto from 'crypto';
import type { ActiveStationEvent, GameMode, RoomSettings } from '../shared/gameTypes.ts';

export type StationEventType = ActiveStationEvent['type'];

interface EventTemplate {
  type: StationEventType;
  title: string;
  description: (stationName: string, extra?: string) => string;
  weight: (mode: GameMode, settings: RoomSettings) => number;
}

const LUGGAGE_ITEMS = [
  { name: 'Brass Tiffin Box', cluePrefix: 'Initials scratched underneath match a ticket ending near' },
  { name: 'Rain-Soaked Diary', cluePrefix: 'A torn entry insists someone changed coaches right after' },
  { name: 'Unclaimed Leather Satchel', cluePrefix: 'Carbon-copy receipt inside lists a tampered stop near' },
  { name: 'Locked Tin Suitcase', cluePrefix: 'A chalked platform mark points away from' },
];

export const EVENT_TEMPLATES: EventTemplate[] = [
  {
    type: 'ticket_inspection',
    title: 'Ticket Inspection',
    description: (station) =>
      `The bell rings at ${station}. Inspectors are checking serial stamps — verify your ticket or inspect a suspect before doors close.`,
    weight: () => 2.4,
  },
  {
    type: 'unexpected_announcement',
    title: 'Unexpected Announcement',
    description: (station, extra) =>
      extra
        ? `Platform speakers crackle at ${station}: "${extra} has been temporarily skipped due to wet signal relays."`
        : `Static cuts through ${station}. The speaker system just broadcast a surprise reroute warning.`,
    weight: (mode) => (mode === 'chaos' ? 2.8 : 1.6),
  },
  {
    type: 'power_failure',
    title: 'Power Failure',
    description: (station) =>
      `Overhead tubes flicker out at ${station}. Emergency lamps stay dim while the relay resets — watch who moves quietly.`,
    weight: (mode, settings) => {
      if (!settings.powerOutagesEnabled) return 0;
      return mode === 'chaos' ? 2.6 : 1.5;
    },
  },
  {
    type: 'compartment_change',
    title: 'Compartment Change',
    description: (station) =>
      `Heavy platform crowding at ${station} forces gangway doors open. Passengers may reposition freely across coaches.`,
    weight: () => 1.8,
  },
  {
    type: 'lost_luggage',
    title: 'Lost Luggage',
    description: (station, extra) =>
      `A stray item (${extra ?? 'locked parcel'}) slides across the Luggage Van floor at ${station}. First passenger inside may claim it.`,
    weight: (mode) => (mode === 'no_trust' ? 1.2 : 2.1),
  },
  {
    type: 'delayed_train',
    title: 'Delayed Train',
    description: (station) =>
      `A red signal holds the train at ${station}. Extra time lets passengers trade clues or debate suspicious movements.`,
    weight: (mode) => (mode === 'chaos' ? 2.0 : 1.3),
  },
  {
    type: 'emergency_stop',
    title: 'Emergency Stop',
    description: (station) =>
      `The brake chain snaps outside ${station}. Everyone must vote: continue onward or pause for a formal inspection.`,
    weight: (mode) => (mode === 'chaos' ? 2.4 : 1.4),
  },
];

export function pickLuggageItem(): { name: string; cluePrefix: string } {
  const idx = crypto.randomInt(0, LUGGAGE_ITEMS.length);
  return LUGGAGE_ITEMS[idx];
}

export function pickNextStationEvent(
  mode: GameMode,
  settings: RoomSettings,
  recentTypes: StationEventType[],
  stationName: string,
  durationMs: number,
  extra?: { skippedStation?: string; luggageName?: string }
): ActiveStationEvent {
  const weighted = EVENT_TEMPLATES.map((tpl) => {
    let w = tpl.weight(mode, settings);
    if (recentTypes.slice(-2).includes(tpl.type)) {
      w *= 0.25;
    }
    return { tpl, weight: w };
  }).filter((item) => item.weight > 0);

  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * total;
  let chosen = weighted[0].tpl;
  for (const item of weighted) {
    roll -= item.weight;
    if (roll <= 0) {
      chosen = item.tpl;
      break;
    }
  }

  const now = Date.now();
  const detail =
    chosen.type === 'unexpected_announcement'
      ? extra?.skippedStation
      : chosen.type === 'lost_luggage'
      ? extra?.luggageName
      : undefined;

  return {
    id: `evt_${crypto.randomBytes(5).toString('hex')}`,
    type: chosen.type,
    title: chosen.title,
    description: chosen.description(stationName, detail),
    stationName,
    startedAt: now,
    endsAt: now + durationMs,
    data: {
      availableItem: chosen.type === 'lost_luggage' ? extra?.luggageName : undefined,
      skippedStation: chosen.type === 'unexpected_announcement' ? extra?.skippedStation : undefined,
      voteContinue: chosen.type === 'emergency_stop' ? 0 : undefined,
      voteInvestigate: chosen.type === 'emergency_stop' ? 0 : undefined,
    },
  };
}
