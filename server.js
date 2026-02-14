const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

loadEnvFile(path.join(__dirname, '.env'));

const PORT = Number(process.env.PORT || 3000);
const SMS_MODE = (process.env.SMS_MODE || 'mock').toLowerCase();
const WIFE_PHONE = process.env.WIFE_PHONE || '';

const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_MESSAGE_LENGTH = 1000;

const recentActivity = [];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml; charset=utf-8'
};

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host}`);

    if (requestUrl.pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        mode: SMS_MODE,
        hasRecipient: Boolean(WIFE_PHONE),
        recentActivity
      });
    }

    if (requestUrl.pathname === '/api/send-sms' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const validationError = validateMessage(body?.message);

      if (validationError) {
        return sendJson(res, 400, { ok: false, error: validationError });
      }

      if (!WIFE_PHONE) {
        return sendJson(res, 400, {
          ok: false,
          error: 'WIFE_PHONE is not configured. Set it in your .env file.'
        });
      }

      let result;
      if (SMS_MODE === 'twilio') {
        result = await sendViaTwilio({
          to: WIFE_PHONE,
          body: body.message.trim()
        });
      } else {
        result = await sendViaMock({ to: WIFE_PHONE, body: body.message.trim() });
      }

      recentActivity.unshift({
        at: new Date().toISOString(),
        mode: SMS_MODE,
        to: maskPhone(WIFE_PHONE),
        preview: body.message.trim().slice(0, 80)
      });
      if (recentActivity.length > 10) {
        recentActivity.length = 10;
      }

      return sendJson(res, 200, { ok: true, result });
    }

    if (req.method === 'GET') {
      return serveStaticFile(req, res, requestUrl.pathname);
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (error) {
    console.error('Unhandled request error:', error);
    sendJson(res, 500, {
      ok: false,
      error: error.message || 'Internal server error'
    });
  }
});

server.listen(PORT, () => {
  console.log(`SMS app running at http://localhost:${PORT}`);
  console.log(`SMS_MODE=${SMS_MODE}`);
});

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;

  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const idx = line.indexOf('=');
    if (idx === -1) continue;

    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();

    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function validateMessage(message) {
  if (typeof message !== 'string') {
    return 'message must be a string';
  }

  const trimmed = message.trim();
  if (!trimmed) {
    return 'message cannot be empty';
  }

  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    return `message too long (${MAX_MESSAGE_LENGTH} chars max)`;
  }

  return null;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';

    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });

    req.on('end', () => {
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });

    req.on('error', reject);
  });
}

async function sendViaMock({ to, body }) {
  await sleep(250);
  console.log(`[MOCK SMS] to=${to} body="${body}"`);
  return {
    provider: 'mock',
    id: `mock_${Date.now()}`,
    to,
    status: 'queued'
  };
}

async function sendViaTwilio({ to, body }) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromPhone = process.env.TWILIO_FROM_PHONE;

  if (!accountSid || !authToken || !fromPhone) {
    throw new Error('Twilio credentials missing. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_PHONE.');
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const bodyParams = new URLSearchParams({
    To: to,
    From: fromPhone,
    Body: body
  });

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: bodyParams
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.message || 'Twilio API request failed');
  }

  return {
    provider: 'twilio',
    id: data.sid,
    to: data.to,
    status: data.status
  };
}

function serveStaticFile(req, res, requestPath) {
  const normalizedPath = requestPath === '/' ? '/index.html' : requestPath;
  const filePath = path.normalize(path.join(PUBLIC_DIR, normalizedPath));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { ok: false, error: 'Forbidden' });
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT') {
        sendJson(res, 404, { ok: false, error: 'Not found' });
      } else {
        sendJson(res, 500, { ok: false, error: 'Could not read file' });
      }
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
      'Cache-Control': 'no-store'
    });
    res.end(data);
  });
}

function maskPhone(phone) {
  const clean = String(phone).trim();
  if (clean.length < 4) return '***';
  return `${'*'.repeat(Math.max(0, clean.length - 4))}${clean.slice(-4)}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
