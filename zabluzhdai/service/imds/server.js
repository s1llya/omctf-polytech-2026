import http from 'node:http';

const FLOCI_URL = process.env.FLOCI_URL || 'http://floci:4566';
const REGION = process.env.AWS_REGION || 'us-east-1';
const PORT = Number.parseInt(process.env.PORT || '8080', 10);
const CACHE_MS = Number.parseInt(process.env.CACHE_MS || '5000', 10);

let cache = { at: 0, instance: null, userData: null };

function form(params) {
  return new URLSearchParams(params).toString();
}

async function flociQuery(params) {
  const res = await fetch(FLOCI_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form({ Version: '2016-11-15', ...params }),
  });
  return res.text();
}

function tagValue(xml) {
  const pick = (re) => {
    const m = xml.match(re);
    return m ? m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : null;
  };
  return {
    instanceId: pick(/<instanceId>([^<]+)<\/instanceId>/),
    imageId: pick(/<imageId>([^<]+)<\/imageId>/),
    instanceType: pick(/<instanceType>([^<]+)<\/instanceType>/),
    privateIpAddress: pick(/<privateIpAddress>([^<]+)<\/privateIpAddress>/),
    publicIpv4: pick(/<ipAddress>([^<]+)<\/ipAddress>/),
    availabilityZone: pick(/<availabilityZone>([^<]+)<\/availabilityZone>/),
    state: pick(/<name>([^<]*)<\/name>/),
    mac: pick(/<macAddress>([^<]+)<\/macAddress>/),
  };
}

async function pickInstanceId() {
  if (process.env.INSTANCE_ID) return process.env.INSTANCE_ID;
  const xml = await flociQuery({ Action: 'DescribeInstances' });
  const ids = [...xml.matchAll(/<instanceId>([^<]+)<\/instanceId>/g)].map((m) => m[1]);
  return ids.find((id) => id) || null;
}

async function refresh(force = false) {
  if (!force && cache.instance && Date.now() - cache.at < CACHE_MS) return cache;
  try {
    const id = await pickInstanceId();
    if (!id) throw new Error('no instance');
    const described = await flociQuery({ Action: 'DescribeInstances', 'InstanceId.1': id });
    const meta = tagValue(described);
    const attr = await flociQuery({ Action: 'DescribeInstanceAttribute', InstanceId: id, Attribute: 'userData' });
    const valueMatch = attr.match(/<value>([^<]*)<\/value>/);
    let userData = '';
    if (valueMatch && valueMatch[1]) {
      userData = Buffer.from(valueMatch[1], 'base64').toString('utf8');
    }
    cache = { at: Date.now(), instance: { id, ...meta }, userData };
  } catch (err) {
    if (!cache.instance) cache = { at: Date.now(), instance: { id: 'unknown' }, userData: '' };
  }
  return cache;
}

const IDENTITY_DOC = (meta) =>
  JSON.stringify(
    {
      accountId: '000000000000',
      architecture: 'x86_64',
      availabilityZone: meta.availabilityZone || `${REGION}a`,
      instanceId: meta.id,
      instanceType: meta.instanceType || 't3.nano',
      imageId: meta.imageId,
      privateIp: meta.privateIpAddress,
      region: REGION,
      version: '2017-09-30',
    },
    null,
    2,
  );

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const send = (status, body, type = 'text/plain') => {
    res.writeHead(status, { 'content-type': type });
    res.end(body);
  };

  if (req.method === 'PUT' && p === '/latest/api/token') {
    if (!req.headers['x-aws-ec2-metadata-token-ttl-seconds']) return send(400, 'missing ttl header');
    return send(200, 'imdsv2-' + Math.random().toString(36).slice(2));
  }

  const { instance, userData } = await refresh();

  switch (p) {
    case '/':
    case '/latest':
      return send(200, 'latest');
    case '/latest/user-data':
      if (!userData) return send(404, 'not found');
      return send(200, userData, 'application/octet-stream');
    case '/latest/meta-data/':
      return send(200, ['ami-id', 'instance-id', 'instance-type', 'local-ipv4', 'local-hostname', 'placement/', 'iam/'].join('\n'));
    case '/latest/meta-data/instance-id':
      return send(200, instance.id);
    case '/latest/meta-data/ami-id':
      return send(200, instance.imageId || 'ami-0zabluzh0000000');
    case '/latest/meta-data/instance-type':
      return send(200, instance.instanceType || 't3.nano');
    case '/latest/meta-data/local-ipv4':
      return send(200, instance.privateIpAddress || '10.0.0.10');
    case '/latest/meta-data/public-ipv4':
      return send(200, instance.publicIpv4 || instance.privateIpAddress || '203.0.113.10');
    case '/latest/meta-data/local-hostname':
    case '/latest/meta-data/hostname':
      return send(200, `ip-${(instance.privateIpAddress || '10-0-0-10').replaceAll('.', '-')}.ec2.internal`);
    case '/latest/meta-data/mac':
      return send(200, instance.mac || '0a:1b:2c:3d:4e:5f');
    case '/latest/meta-data/security-groups':
      return send(200, 'zabluzh-app');
    case '/latest/meta-data/placement/region':
      return send(200, REGION);
    case '/latest/meta-data/placement/availability-zone':
      return send(200, instance.availabilityZone || `${REGION}a`);
    case '/latest/meta-data/iam/info':
      return send(200, JSON.stringify({ Code: 'Success', InstanceProfileArn: 'arn:aws:iam::000000000000:instance-profile/zabluzh-app', LastUpdated: new Date().toISOString(), InstanceProfileId: 'AIPAZABLUZHAPP' }), 'application/json');
    case '/latest/meta-data/iam/security-credentials/':
      return send(200, 'zabluzh-app');
    case '/latest/meta-data/iam/security-credentials/zabluzh-app':
      return send(200, JSON.stringify({ Code: 'Success', Type: 'AWS-HMAC', AccessKeyId: 'ASIAZABLUZHAPP00000', SecretAccessKey: 'floci-local-only', Token: 'floci-local-only', Expiration: new Date(Date.now() + 3600e3).toISOString() }), 'application/json');
    case '/latest/dynamic/instance-identity/document':
      return send(200, IDENTITY_DOC(instance), 'application/json');
    default:
      return send(404, 'not found');
  }
}

http
  .createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error(err);
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('bridge error');
    });
  })
  .listen(PORT, '0.0.0.0', () => console.log(`IMDS bridge on :${PORT} -> ${FLOCI_URL}`));
