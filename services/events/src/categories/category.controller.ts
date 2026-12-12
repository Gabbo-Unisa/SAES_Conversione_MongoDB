import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { parseInput } from '@eventflow/service-runtime';
import { requireAdmin, uuidParam } from '../access';
import { UserGuard, type UserRequest } from '../user.guard';
import { categoryInput, CategoryService } from './category.service';

/** Le categorie tra cui scegliere nel modulo di un evento (UC-EVT-01, passo 2). */
@Controller('api/v1/event-categories')
@UseGuards(UserGuard)
export class CategoryController {
  constructor(@Inject(CategoryService) private readonly categories: CategoryService) {}
  @Get() list() {
    return this.categories.active();
  }
}

/** Gestione delle categorie di evento: solo l'amministratore (UC-ADM-02). */
@Controller('api/v1/admin/categories')
@UseGuards(UserGuard)
export class AdminCategoryController {
  constructor(@Inject(CategoryService) private readonly categories: CategoryService) {}
  @Get() list(@Req() request: UserRequest) {
    requireAdmin(request.actor);
    return this.categories.list();
  }
  @Post() create(@Req() request: UserRequest, @Body() body: unknown) {
    requireAdmin(request.actor);
    return this.categories.create(parseInput(categoryInput, body));
  }
  @Patch(':categoryId') update(
    @Req() request: UserRequest,
    @Param('categoryId') id: string,
    @Body() body: unknown,
  ) {
    requireAdmin(request.actor);
    return this.categories.update(uuidParam(id), parseInput(categoryInput, body));
  }
  @Post(':categoryId/deactivate') @HttpCode(200) deactivate(
    @Req() request: UserRequest,
    @Param('categoryId') id: string,
  ) {
    requireAdmin(request.actor);
    return this.categories.setActive(uuidParam(id), false);
  }
  @Post(':categoryId/reactivate') @HttpCode(200) reactivate(
    @Req() request: UserRequest,
    @Param('categoryId') id: string,
  ) {
    requireAdmin(request.actor);
    return this.categories.setActive(uuidParam(id), true);
  }
  @Delete(':categoryId') remove(@Req() request: UserRequest, @Param('categoryId') id: string) {
    requireAdmin(request.actor);
    return this.categories.remove(uuidParam(id));
  }
}
