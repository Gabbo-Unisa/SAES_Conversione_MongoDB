import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  APPROVED_COVER_MIME_TYPE,
  COVER_MULTIPART_LIMITS,
  COVER_UPLOAD_FIELD,
  type OrganizerImageKind,
} from '@eventflow/event-contracts';
import { ApiError } from '@eventflow/service-runtime';
import { uuidParam } from '../access';
import { UserGuard, type UserRequest } from '../user.guard';
import { OrganizerImages, type ImageUpload } from './images';
import { OrganizerPages } from './pages';

/** Come si scrive nell'indirizzo lo scopo di un'immagine. */
const imageKinds: Record<string, OrganizerImageKind> = {
  logo: 'LOGO',
  header: 'HEADER',
  'ticket-logo': 'TICKET_LOGO',
};

/** Impostazioni di pagina pubblica e biglietti: solo il gestore del proprio organizzatore. */
@Controller('api/v1/organizations/:id')
@UseGuards(UserGuard)
export class OrganizerPageController {
  constructor(
    @Inject(OrganizerPages) private readonly pages: OrganizerPages,
    @Inject(OrganizerImages) private readonly images: OrganizerImages,
  ) {}
  @Get('page') page(@Req() req: UserRequest, @Param('id') id: string) {
    return this.pages.own(req.actor, uuidParam(id));
  }
  @Put('page') savePage(@Req() req: UserRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.pages.save(req.actor, uuidParam(id), body);
  }
  @Get('ticket-template') template(@Req() req: UserRequest, @Param('id') id: string) {
    return this.pages.ownTemplate(req.actor, uuidParam(id));
  }
  @Put('ticket-template') saveTemplate(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.pages.saveTemplate(req.actor, uuidParam(id), body);
  }
  @Post('images/:kind')
  @UseInterceptors(FileInterceptor(COVER_UPLOAD_FIELD, { limits: COVER_MULTIPART_LIMITS }))
  upload(
    @Req() req: UserRequest,
    @Param('id') id: string,
    @Param('kind') kind: string,
    @UploadedFile() file: ImageUpload | undefined,
  ) {
    const imageKind = Object.hasOwn(imageKinds, kind) ? imageKinds[kind] : undefined;
    if (!imageKind) throw new ApiError(404, 'NOT_FOUND', 'Percorso non trovato.');
    return this.images.upload(req.actor, uuidParam(id), imageKind, file);
  }
}

/** Quello che i clienti possono leggere senza accedere. */
@Controller('api/v1')
export class PublicOrganizerPageController {
  constructor(
    @Inject(OrganizerPages) private readonly pages: OrganizerPages,
    @Inject(OrganizerImages) private readonly images: OrganizerImages,
  ) {}
  @Get('organizers/:id/page') page(@Param('id') id: string) {
    return this.pages.publicPage(uuidParam(id));
  }
  @Get('organizers/:id/ticket-template') template(@Param('id') id: string) {
    return this.pages.publicTemplate(uuidParam(id));
  }
  @Get('organizer-images/:id') async image(@Param('id') id: string, @Res() response: Response) {
    const result = await this.images.read(uuidParam(id));
    response.setHeader('content-type', APPROVED_COVER_MIME_TYPE);
    response.setHeader('cache-control', 'public, max-age=31536000, immutable');
    response.setHeader('etag', `"${result.id}"`);
    response.send(result.body);
  }
}
