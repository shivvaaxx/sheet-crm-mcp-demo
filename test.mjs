// node --test test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './local.mjs';

test('sheet CRM over HTTP', async (t) => {
  const app = await start({ port: 0 });
  t.after(app.close);
  let id = 0;
  const post = (body, auth = `Bearer ${app.token}`) =>
    fetch(app.url, { method: 'POST', headers: auth ? { authorization: auth } : {}, body: JSON.stringify(body) });
  const rpc = async (method, params) => (await (await post({ jsonrpc: '2.0', id: ++id, method, params })).json()).result;
  const call = (name, args) => rpc('tools/call', { name, arguments: args });
  const ping = { jsonrpc: '2.0', id: 0, method: 'ping' };

  await t.test('rejects missing, wrong and unset tokens', async () => {
    assert.equal((await post(ping, null)).status, 401);
    assert.equal((await post(ping, 'Bearer wrong')).status, 401);
    const saved = app.env.CONNECTOR_TOKEN;
    for (const unset of [undefined, '']) {
      app.env.CONNECTOR_TOKEN = unset;
      assert.equal((await post(ping, `Bearer ${unset}`)).status, 401);
    }
    app.env.CONNECTOR_TOKEN = saved;
  });

  await t.test('handshake and exactly two tools', async () => {
    assert.equal((await rpc('initialize', { protocolVersion: '2025-06-18' })).protocolVersion, '2025-06-18');
    assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    assert.deepEqual((await rpc('tools/list')).tools.map((tool) => tool.name), ['search_contacts', 'add_contact']);
  });

  await t.test('search finds a contact and needs a real query', async () => {
    const found = JSON.parse((await call('search_contacts', { query: 'arjun' })).content[0].text);
    assert.equal(found.total, 1);
    assert.equal(found.contacts[0].email, 'arjun@example.com');
    assert.equal((await call('search_contacts', { query: '  ' })).isError, true);
  });

  await t.test('adds one row, as plain text', async () => {
    const before = app.rows.length;
    await call('add_contact', { name: 'New Person', notes: '=HYPERLINK("http://example.com")' });
    assert.equal(app.rows.length, before + 1);
    assert.equal(app.rows.at(-1)[3], '=HYPERLINK("http://example.com")');
    assert.match(app.seen.appendUrls.at(-1), /valueInputOption=RAW/);
  });

  await t.test('a broken Google key is never echoed', async () => {
    const saved = app.env.GOOGLE_SERVICE_ACCOUNT;
    app.env.GOOGLE_SERVICE_ACCOUNT = 'SECRETKEY';
    const reply = await call('search_contacts', { query: 'arjun' });
    assert.equal(reply.isError, true);
    assert.doesNotMatch(reply.content[0].text, /SECRET/);
    app.env.GOOGLE_SERVICE_ACCOUNT = saved;
  });

  await t.test('refuses delete, bulk and unknown input', async () => {
    const before = app.rows.length;
    for (const [name, args] of [
      ['delete_contact', { name: 'Mei' }],
      ['add_contact', [{ name: 'A' }, { name: 'B' }]],
      ['add_contact', { name: ['A', 'B'] }],
      ['add_contact', { name: 'A', row: '1' }],
      ['add_contact', {}],
    ]) {
      assert.equal((await call(name, args)).isError, true, `${name} ${JSON.stringify(args)}`);
    }
    assert.equal(app.rows.length, before);
  });
});
