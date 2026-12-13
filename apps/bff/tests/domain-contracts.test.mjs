import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  EVENT_CURRENCY,
  MAX_EVENT_DESCRIPTION_LENGTH,
  MAX_EVENT_TITLE_LENGTH,
  MAX_SEARCH_FACETS,
  MAX_SEARCH_PAGE,
  MAX_SEARCH_PAGE_SIZE,
  MAX_SEARCH_SUGGESTIONS,
  MAX_SEATS_PER_ROW,
  MAX_VENUE_FEATURE_DIMENSION,
  MAX_VENUE_MAP_COORDINATE,
  MAX_VENUE_MAP_DIMENSION,
  MAX_VENUE_MAP_FEATURES,
  MAX_VENUE_ROWS,
  MAX_VENUE_SEATS,
  MIN_VENUE_FEATURE_DIMENSION,
  MIN_VENUE_MAP_DIMENSION,
  ORDER_CANCEL_REASONS,
  ORDER_STATES,
  RESERVATION_STATES,
  SEAT_STATES,
  venueSeatIdSchema,
} from '@eventflow/event-contracts';

const bffSpec = JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'));
const schemas = bffSpec.components.schemas;

test('BFF OpenAPI advertises the runtime limits for halls, drafts, and orders', () => {
  const config = schemas.EventConfiguration.properties;
  const layout = schemas.EventLayout.properties;
  assert.equal(layout.rows.maximum, MAX_VENUE_ROWS);
  assert.equal(layout.columns.maximum, MAX_SEATS_PER_ROW);
  assert.equal(layout.overrides.maxItems, MAX_VENUE_SEATS);
  assert.deepEqual(config.currency.enum, [EVENT_CURRENCY]);
  assert.deepEqual(schemas.Order.properties.currency.enum, [EVENT_CURRENCY]);
  assert.equal(schemas.EventInput.properties.title.maxLength, MAX_EVENT_TITLE_LENGTH);
  assert.equal(schemas.EventInput.properties.description.maxLength, MAX_EVENT_DESCRIPTION_LENGTH);

  // Gli stati della traccia, uguali nei servizi e nel contratto pubblico.
  assert.deepEqual(schemas.Reservation.properties.state.enum, [...RESERVATION_STATES]);
  assert.deepEqual(schemas.Order.properties.state.enum, [...ORDER_STATES]);
  assert.deepEqual(schemas.Order.properties.cancelReason.enum, [...ORDER_CANCEL_REASONS, null]);
  assert.deepEqual(schemas.PublicSale.properties.seats.items.properties.state.enum, [
    ...SEAT_STATES,
  ]);

  const map = schemas.VenueMap.properties;
  for (const size of [map.width, map.height]) {
    assert.equal(size.minimum, MIN_VENUE_MAP_DIMENSION);
    assert.equal(size.maximum, MAX_VENUE_MAP_DIMENSION);
  }
  assert.equal(map.seats.maxItems, MAX_VENUE_SEATS);
  assert.equal(map.features.maxItems, MAX_VENUE_MAP_FEATURES);
  const seat = map.seats.items.properties;
  const feature = map.features.items.properties;
  for (const position of [seat, feature]) {
    assert.equal(position.x.maximum, MAX_VENUE_MAP_COORDINATE);
    assert.equal(position.y.maximum, MAX_VENUE_MAP_COORDINATE);
  }
  for (const size of [feature.width, feature.height]) {
    assert.equal(size.minimum, MIN_VENUE_FEATURE_DIMENSION);
    assert.equal(size.maximum, MAX_VENUE_FEATURE_DIMENSION);
  }
  const seatId = new RegExp(seat.seatId.pattern);
  for (const id of [
    'r1-s1',
    `r${MAX_VENUE_ROWS}-s${MAX_SEATS_PER_ROW}`,
    'r01-s1',
    'r1-s0',
    `r${MAX_VENUE_ROWS + 1}-s1`,
    `r1-s${MAX_SEATS_PER_ROW + 1}`,
  ]) {
    assert.equal(seatId.test(id), venueSeatIdSchema.safeParse(id).success, id);
  }
});

test('Search and BFF OpenAPI agree with runtime result, facet and suggestion limits', () => {
  const searchSpec = JSON.parse(
    readFileSync(new URL('../search.openapi.json', import.meta.url), 'utf8'),
  );
  for (const spec of [bffSpec, searchSpec]) {
    const { SearchPage, SearchSuggestions } = spec.components.schemas;
    assert.equal(SearchPage.properties.events.maxItems, MAX_SEARCH_PAGE_SIZE);
    assert.equal(SearchPage.properties.page.maximum, MAX_SEARCH_PAGE);
    assert.equal(SearchPage.properties.pages.maximum, MAX_SEARCH_PAGE);
    assert.equal(SearchPage.properties.pageSize.maximum, MAX_SEARCH_PAGE_SIZE);
    const { cities, categories, organizers } = SearchPage.properties.facets.properties;
    for (const facet of [cities, categories, organizers])
      assert.equal(facet.maxItems, MAX_SEARCH_FACETS);
    assert.equal(SearchSuggestions.properties.suggestions.maxItems, MAX_SEARCH_SUGGESTIONS);
    for (const path of ['/api/v1/search/events', '/api/v1/search/suggest']) {
      const { parameters } = spec.paths[path].get;
      assert.equal(parameters.find(({ name }) => name === 'page').schema.maximum, MAX_SEARCH_PAGE);
      assert.equal(
        parameters.find(({ name }) => name === 'pageSize').schema.maximum,
        MAX_SEARCH_PAGE_SIZE,
      );
    }
  }
});
