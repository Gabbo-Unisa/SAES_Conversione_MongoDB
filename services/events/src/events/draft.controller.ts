import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { MAX_EVENT_DESCRIPTION_LENGTH, MAX_EVENT_TITLE_LENGTH } from '@eventflow/event-contracts';
import { parseInput } from '@eventflow/service-runtime';
import { uuidParam } from '../access';
import { UserGuard, type UserRequest } from '../user.guard';
import { DraftService } from './draft.service';

const draftInput = z.strictObject({
  title: z.string().trim().min(2).max(MAX_EVENT_TITLE_LENGTH),
  description: z.string().trim().max(MAX_EVENT_DESCRIPTION_LENGTH).default(''),
  categoryId: z
    .uuid()
    .transform((value) => value.toLowerCase())
    .nullable()
    .optional(),
});
const configurationInput = z.strictObject({
  revision: z.number().int().nonnegative(),
  configuration: z.unknown(),
});

@Controller('api/v1/organizations/:id')
@UseGuards(UserGuard)
export class DraftController {
  constructor(@Inject(DraftService) private readonly drafts: DraftService) {}
  @Get('venues') venues(@Req() req: UserRequest, @Param('id') id: string) {
    return this.drafts.venues(req.actor, uuidParam(id));
  }
  @Get('events') list(@Req() req: UserRequest, @Param('id') id: string) {
    return this.drafts.list(req.actor, uuidParam(id));
  }
  @Post('events') create(@Req() req: UserRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.drafts.create(req.actor, uuidParam(id), parseInput(draftInput, body));
  }
  @Get('events/:eventId') get(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Param('eventId') eventId: string,
  ) {
    return this.drafts.get(req.actor, uuidParam(id), uuidParam(eventId));
  }
  @Patch('events/:eventId') update(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    return this.drafts.update(
      req.actor,
      uuidParam(id),
      uuidParam(eventId),
      parseInput(draftInput, body),
    );
  }
  /** Bozza incompleta di luogo, date e categorie (UC-EVT-01, flusso 3a). */
  @Put('events/:eventId/draft-configuration') configureDraft(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    const input = parseInput(configurationInput, body);
    return this.drafts.configureDraft(
      req.actor,
      uuidParam(id),
      uuidParam(eventId),
      input.revision,
      input.configuration,
    );
  }
  @Put('events/:eventId/configuration') configure(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
  ) {
    const input = parseInput(configurationInput, body);
    return this.drafts.configure(
      req.actor,
      uuidParam(id),
      uuidParam(eventId),
      input.revision,
      input.configuration,
    );
  }
}
