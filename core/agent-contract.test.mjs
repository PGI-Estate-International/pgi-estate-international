import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// The public documents describe the deployed pgi-estate.com API, not an older local backend.
const read = name => readFile(new URL('../'+name, import.meta.url), 'utf8');
const sorted = values => [...values].sort();
const equalSet = (actual, expected) => {
  assert.equal(new Set(actual).size, actual.length, 'duplicate values');
  assert.deepEqual(sorted(actual), sorted(expected));
};

test('agent search, draft and discovery publish the same 47 destination markets', async () => {
  const [api, discovery, llms] = await Promise.all([read('agent/openapi.json').then(JSON.parse), read('agent/discovery.json').then(JSON.parse), read('llms.txt')]);
  const params = api.paths['/catalog/listings'].get.parameters;
  const draft = api.components.schemas.Draft.properties;
  const published = discovery.markets;
  assert.equal(published.length, 47);
  assert.equal(discovery.languages.length, 30);
  for (const code of ['CO','CR','PA','DO','FR']) assert.ok(published.includes(code), code);
  equalSet(params.find(p=>p.name==='country').schema.enum, published);
  equalSet(draft.country.enum, published);
  assert.match(llms, /30 interface languages, 47 selectable markets/);
  const line = llms.match(/^\s*- Supported destination codes: ([A-Z ,]+)\./m);
  assert.ok(line, 'machine-readable destination codes absent');
  equalSet(line[1].split(',').map(s=>s.trim()), published);
});

test('agent search and draft permit the same property currencies without granting payment access', async () => {
  const api = JSON.parse(await read('agent/openapi.json'));
  const currencies = api.paths['/catalog/listings'].get.parameters.find(p=>p.name==='currency').schema.enum;
  assert.equal(currencies.length, 22);
  for (const code of ['COP','CRC','PAB','DOP','EUR']) assert.ok(currencies.includes(code), code);
  equalSet(api.components.schemas.Draft.properties.currency.enum, currencies);
  assert.match(api.info.description, /No direct publication or payment by agents/);
});
