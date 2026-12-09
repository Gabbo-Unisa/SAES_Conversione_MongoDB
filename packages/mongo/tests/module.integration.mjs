/**
 * Il modulo NestJS: un servizio riceve client e database con la dependency injection.
 */
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MONGO_CLIENT, MONGO_DATABASE, MongoModule, pingMongo } from '../dist/index.js';
import { rootUrl } from './helpers.mjs';

test('MongoModule: il servizio riceve il suo database e allo spegnimento chiude la connessione', async () => {
  const name = `test-${randomUUID()}`;
  // Come un AppModule che importa MongoModule (il decoratore @Module, chiamato a mano).
  class ServiceModule {}
  Module({ imports: [MongoModule.forService({ url: rootUrl(name), appName: 'saes-test' })] })(
    ServiceModule,
  );
  const app = await NestFactory.createApplicationContext(ServiceModule, { logger: false });
  const client = app.get(MONGO_CLIENT);
  const db = app.get(MONGO_DATABASE);
  assert.equal(db.databaseName, name);
  await pingMongo(db);
  let closed = false;
  client.on('topologyClosed', () => {
    closed = true;
  });
  await app.close();
  assert.equal(closed, true);
});

test('MongoModule: un indirizzo senza database viene rifiutato subito', () => {
  assert.throws(
    () => MongoModule.forService({ url: rootUrl(), appName: 'saes-test' }),
    /deve indicare il database/,
  );
});
