// Runs worker.js on your own computer with a fake Google Sheet of made-up contacts.
// No Google account or internet needed:  node local.mjs
import { createServer } from 'node:http';
import { generateKeyPairSync, randomBytes, createVerify } from 'node:crypto';
import worker from './worker.js';

export async function start({ port = 8787, token = randomBytes(24).toString('hex') } = {}) {
  const rows = [
    ['Name', 'Email', 'Phone', 'Notes'],
    ['Mei Lin (made up)', 'mei@example.com', '0000 0001', 'Asked for a quote'],
    ['Arjun Rao (made up)', 'arjun@example.com', '0000 0002', 'Repeat customer'],
    ['Sara Tan (made up)', 'sara@example.com', '0000 0003', 'Call in January'],
  ];
  const seen = { appendUrls: [] };
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });

  const fake = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const send = (data, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    if (req.url === '/token') {
      const [head, claims, signature] = new URLSearchParams(body).get('assertion').split('.');
      const valid = createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey, signature, 'base64url');
      return valid ? send({ access_token: 'fake-google-token' }) : send({}, 401);
    }
    if (req.headers.authorization !== 'Bearer fake-google-token') return send({}, 401);
    if (req.method === 'GET') return send({ values: rows });
    if (req.url.includes(':append')) {
      seen.appendUrls.push(req.url);
      rows.push(...JSON.parse(body).values);
      return send({});
    }
    return send({}, 405);
  });
  await new Promise((done) => fake.listen(0, '127.0.0.1', done));
  const google = `http://127.0.0.1:${fake.address().port}`;

  const env = {
    CONNECTOR_TOKEN: token,
    SHEET_ID: 'demo',
    SHEETS_BASE_URL: `${google}/sheets`,
    GOOGLE_TOKEN_URL: `${google}/token`,
    GOOGLE_SERVICE_ACCOUNT: JSON.stringify({
      client_email: 'demo@example.com',
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    }),
  };

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const request = new Request(`http://127.0.0.1${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    const response = await worker.fetch(request, env);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise((done) => server.listen(port, '127.0.0.1', done));

  return {
    url: `http://127.0.0.1:${server.address().port}/mcp`,
    token, env, rows, seen,
    close: () => [server, fake].forEach((s) => { s.closeAllConnections(); s.close(); }),
  };
}

if (import.meta.filename === process.argv[1]) {
  const { url, token } = await start();
  console.log(`MCP server: ${url}\nHeader:     Authorization: Bearer ${token}\nCtrl+C to stop.`);
}
