import { Controller, Get, Inject, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiError } from '@eventflow/service-runtime';
import { AuthService } from './auth.service';
import { safeReturnTo } from './config';

/** Pagina di accesso del sito (React, nel sito dei clienti). */
const LOGIN_PAGE = '/accedi';

@Controller('api/v1/auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  /** I pulsanti "Accedi" delle due app puntano qui: porta alla pagina di accesso. */
  @Get('login')
  login(@Query('returnTo') returnTo: unknown, @Res() response: Response) {
    response.setHeader('cache-control', 'no-store');
    response.redirect(302, `${LOGIN_PAGE}?returnTo=${encodeURIComponent(safeReturnTo(returnTo))}`);
  }

  @Get('session')
  async session(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader('cache-control', 'no-store');
    if (!this.auth.readSessionCookie(request)) return { user: null };
    try {
      // Il controllo periodico conta solo se la pagina è stata toccata da poco (x-saes-idle-ms):
      // così chi scrive a lungo in una pagina senza altre richieste non perde la sessione.
      const { session } = await this.auth.requireSession(request, { allowTemporaryPassword: true });
      return { user: session.user, csrfToken: session.csrf };
    } catch (error) {
      if (error instanceof ApiError && error.getStatus() === 401) {
        response.setHeader('set-cookie', this.auth.expiredSessionCookie());
        return { user: null };
      }
      throw error;
    }
  }

  @Post('logout')
  async logout(@Req() request: Request, @Res() response: Response) {
    const { session } = await this.auth.requireSession(request, { allowTemporaryPassword: true });
    this.auth.assertCsrf(request, session.csrf);
    const cookies = await this.auth.identity.signOut(
      this.auth.sessionCookieName(),
      this.auth.readSessionCookie(request) ?? '',
      request.header('origin'),
    );
    response.setHeader('set-cookie', cookies.length ? cookies : this.auth.expiredSessionCookie());
    response.setHeader('cache-control', 'no-store');
    response.status(200).json({ logoutUrl: '/' });
  }
}
