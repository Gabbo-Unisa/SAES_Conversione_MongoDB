import type { Db } from 'mongodb';
import { eventState } from '@eventflow/event-contracts';
import { admissionWindow, windowView } from './admission';
import {
  assignmentId,
  collections,
  type Collections,
  type EventDocument,
  type Schedule,
} from './collections';
import { notAssigned, type StaffActor } from './check-in';

/** Quanti eventi attuali (non conclusi) si mostrano al massimo: un addetto non ne ha così tanti. */
const ASSIGNED_EVENTS_LIMIT = 200;

/**
 * UC-ACS-01: gli eventi assegnati all'addetto, Pubblicati o In corso, in ordine di data. Le bozze
 * diventano visibili solo dopo la pubblicazione; gli eventi conclusi escono dall'elenco.
 */
export class AssignedEvents {
  private readonly c: Collections;

  constructor(
    db: Db,
    private readonly leadMinutes: number,
  ) {
    this.c = collections(db);
  }

  async list(staff: StaffActor) {
    const now = new Date();
    await this.requireActive(staff);
    // Il filtro sugli eventi attuali sta nell'unione con le assegnazioni, prima del limite: chi ha
    // molte assegnazioni vecchie (eventi conclusi) vede comunque tutti gli eventi di oggi.
    const events = await this.c.assignments
      .aggregate<EventDocument>([
        { $match: { userId: staff.userId, organizerId: staff.organizerId } },
        {
          $lookup: {
            from: 'events',
            localField: 'eventId',
            foreignField: '_id',
            pipeline: [
              {
                $match: {
                  organizerId: staff.organizerId,
                  status: 'PUBBLICATO',
                  'schedule.endsAt': { $gt: now },
                },
              },
            ],
            as: 'event',
          },
        },
        { $unwind: '$event' },
        { $replaceRoot: { newRoot: '$event' } },
        { $sort: { 'schedule.startsAt': 1, _id: 1 } },
        { $limit: ASSIGNED_EVENTS_LIMIT },
      ])
      .toArray();
    return {
      events: events.flatMap((event) =>
        event.schedule ? [this.view(event, event.schedule, now)] : [],
      ),
    };
  }

  /** Il dettaglio dice anche se i varchi sono aperti; se l'assegnazione è stata revocata, 403. */
  async detail(staff: StaffActor, eventId: string) {
    const now = new Date();
    await this.requireActive(staff);
    const [assignment, event] = await Promise.all([
      this.c.assignments.findOne({
        _id: assignmentId(eventId, staff.userId),
        organizerId: staff.organizerId,
      }),
      this.c.events.findOne({ _id: eventId, organizerId: staff.organizerId }),
    ]);
    const state = event && eventState(event, now);
    if (!assignment || !event?.schedule || (state !== 'PUBBLICATO' && state !== 'IN_CORSO'))
      throw notAssigned();
    return this.view(event, event.schedule, now);
  }

  private async requireActive(staff: StaffActor) {
    const member = await this.c.staff.findOne({
      _id: staff.userId,
      organizerId: staff.organizerId,
    });
    if (!member?.active) throw notAssigned();
  }

  private view(event: EventDocument, schedule: Schedule, now: Date) {
    return {
      eventId: event._id,
      title: event.title,
      state: eventState(event, now),
      startsAt: schedule.startsAt.toISOString(),
      endsAt: schedule.endsAt.toISOString(),
      timeZone: schedule.timeZone,
      venueName: schedule.venueName ?? null,
      city: schedule.city,
      address: schedule.address,
      window: windowView(admissionWindow(schedule, this.leadMinutes), now),
    };
  }
}
