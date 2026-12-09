// App Store Connect API helper (runs in GitHub Actions; key comes from secret ASC_KEY_P8)
// usage: node scripts/asc.mjs asc-request.json
import crypto from 'node:crypto';
import fs from 'node:fs';

const KEY_ID = process.env.ASC_KEY_ID, ISSUER = process.env.ASC_ISSUER_ID, P8 = process.env.ASC_KEY_P8;
const b64u = (b) => Buffer.from(b).toString('base64url');
function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iss: ISSUER, iat: now, exp: now + 1100, aud: 'appstoreconnect-v1' }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: P8, dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64u(sig)}`;
}
async function api(method, path, body) {
  const r = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    method, headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json; try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
  console.log(`${method} ${path} -> ${r.status}`);
  if (!r.ok) { console.log(JSON.stringify(json, null, 1)); throw new Error(`HTTP ${r.status}`); }
  return json;
}

const cmds = {
  // {"cmd":"status","apps":["6844474003"]}
  async status({ apps }) {
    for (const app of apps) {
      const v = await api('GET', `/v1/apps/${app}/appStoreVersions?limit=3&fields[appStoreVersions]=versionString,appStoreState,appVersionState`);
      const b = await api('GET', `/v1/builds?filter[app]=${app}&sort=-uploadedDate&limit=3&fields[builds]=version,processingState,uploadedDate`);
      console.log('RESULT', JSON.stringify({ app,
        versions: v.data.map((x) => ({ id: x.id, ...x.attributes })),
        builds: b.data.map((x) => ({ id: x.id, ...x.attributes })) }));
    }
  },
  // {"cmd":"attach-latest-build","app":"...","version":"<appStoreVersion id>"}
  async 'attach-latest-build'({ app, version }) {
    const b = await api('GET', `/v1/builds?filter[app]=${app}&filter[processingState]=VALID&sort=-uploadedDate&limit=1`);
    if (!b.data.length) throw new Error('no VALID build');
    await api('PATCH', `/v1/appStoreVersions/${version}/relationships/build`, { data: { type: 'builds', id: b.data[0].id } });
    console.log('RESULT', JSON.stringify({ attached: b.data[0].id, buildVersion: b.data[0].attributes.version }));
  },
  // {"cmd":"raw","method":"GET","path":"/v1/...","body":{...}}
  async raw({ method, path, body }) {
    const j = await api(method, path, body);
    console.log('RESULT', JSON.stringify(j).slice(0, 20000));
  },
};

const reqs = [].concat(JSON.parse(fs.readFileSync(process.argv[2] || 'asc-request.json', 'utf8')));
let failed = false;
for (const q of reqs) {
  try { await cmds[q.cmd](q); } catch (e) { failed = true; console.log('ERROR', q.cmd, e.message); }
}
process.exit(failed ? 1 : 0);
