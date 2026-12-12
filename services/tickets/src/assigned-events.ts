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
    const eventIds = (
      await this.c.assignments
        .find({ userId: staff.userId, organizerId: staff.organizerId })
        .limit(ASSIGNED_EVENTS_LIMIT)
        .toArray()
    ).map((assignment) => assignment.eventId);
    const events = await this.c.events
      .find({
        _id: { $in: eventIds },
        organizerId: staff.organizerId,
        status: 'PUBBLICATO',
        'schedule.endsAt': { $gt: now },
      })
      .sort({ 'schedule.startsAt': 1, _id: 1 })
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
      city: schedule.city,
      address: schedule.address,
      window: windowView(admissionWindow(schedule, this.leadMinutes), now),
    };
  }
}
