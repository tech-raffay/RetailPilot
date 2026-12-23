export const whatsappReady = env => Boolean(env?.WHATSAPP_ACCESS_TOKEN && env?.WHATSAPP_PHONE_NUMBER_ID);

function whatsappPhoneUrl(env) {
  const version = /^v\d+\.\d+$/.test(env.WHATSAPP_API_VERSION || '') ? env.WHATSAPP_API_VERSION : 'v21.0';
  return 'https://graph.facebook.com/' + version + '/' + encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID);
}

export async function checkWhatsApp(env) {
  if (!whatsappReady(env)) return 'Add a phone number ID and access token.';
  try {
    const response = await (env.WHATSAPP_FETCH || fetch)(whatsappPhoneUrl(env) + '?fields=id', {
      headers: {Authorization:'Bearer ' + env.WHATSAPP_ACCESS_TOKEN},
      signal: AbortSignal.timeout(8000)
    });
    const data = await response.json();
    if (data.error?.error_subcode === 463) return 'Access token expired. Replace it in server settings.';
    if (response.ok && data.id === env.WHATSAPP_PHONE_NUMBER_ID) return 'Phone number accessible. Check delivery history for receipts.';
    return 'Check the token, phone number ID and permissions.';
  } catch {
    return 'Could not reach Meta. Try again later.';
  }
}

export function normalizeWhatsAppPhone(value) {
  if (typeof value !== 'string') return '';
  let digits = value.trim().replace(/[\s().-]+/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) digits = digits.slice(1);
  else if (digits.startsWith('00')) digits = digits.slice(2);
  else if (/^07\d{9}$/.test(digits)) digits = '44' + digits.slice(1);
  return /^[1-9]\d{6,14}$/.test(digits) ? digits : '';
}

export function whatsappReceiptMessage(shop, order) {
  if (!order?.whatsappReceipt || order.status !== 'Paid') return;
  const customer = shop.customers.find(c => c.id === order.customer);
  const to = normalizeWhatsAppPhone(customer?.phone);
  if (!to) return;
  const pounds = n => '£' + (n / 100).toFixed(2);
  const location = shop.stores.find(store => store.id === order.store)?.name || '';
  const lines = order.items.map(i => i.qty + ' × ' + i.name + ' (' + i.sku + ') ' + pounds(i.qty * i.price));
  return {
    key: 'receipt/' + order.id,
    kind: 'receipt',
    customer: customer.id,
    to,
    text: [
      shop.name + (location ? ' · ' + location : ''),
      'Receipt ' + order.id + ' · ' + new Date(order.date).toISOString().slice(0, 10),
      ...lines,
      ...(order.discount ? ['Discount: ' + order.discount + '%'] : []),
      'VAT: ' + pounds(order.tax),
      'Paid: ' + pounds(order.total) + ' · ' + order.method
    ].join('\n')
  };
}

export function whatsappStockMessage(shop, movements) {
  const to = normalizeWhatsAppPhone(shop.whatsapp?.alertPhone);
  if (!to) return;
  const low = [];
  for (const move of movements) {
    if (move.delta >= 0) continue;
    const product = shop.products.find(p => p.id === move.product);
    if (!product) continue;
    if (move.after <= product.threshold && move.after - move.delta > product.threshold) {
      const store = shop.stores.find(s => s.id === move.store);
      low.push(product.name + ' (' + product.sku + ') · ' + (store?.name || move.store) + ': ' + move.after + ' left (threshold ' + product.threshold + ').');
    }
  }
  if (!low.length) return;
  return {
    key: 'stock/' + movements[0].id,
    kind: 'stock',
    to,
    text: ['Low stock at ' + shop.name, ...low].join('\n')
  };
}

export function whatsappQueueStatement(env, org, job, revision) {
  const payload = JSON.stringify({
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: job.to,
    type: 'text',
    text: { preview_url: false, body: job.text }
  });
  const args = [org + '/' + job.key, org, job.kind, job.customer || null, payload];
  let sql = 'INSERT INTO whatsapp_outbox(id,org_id,kind,customer_id,payload) SELECT ?,?,?,?,?';
  if (revision !== undefined) {
    sql += ' WHERE EXISTS (SELECT 1 FROM organizations WHERE id=? AND revision=?)';
    args.push(org, revision);
  }
  return env.DB.prepare(sql + ' ON CONFLICT(id) DO NOTHING').bind(...args);
}

export async function deliverWhatsApp(env, id) {
  if (!whatsappReady(env)) return false;
  const db = env.DB, now = Date.now();
  const claim = await db.prepare("UPDATE whatsapp_outbox SET next_attempt=?, attempts=attempts+1, first_attempt=coalesce(first_attempt,?) WHERE id=? AND status='queued' AND next_attempt<=?")
    .bind(now + 60000, now, id, now).run();
  if (!claim.meta.changes) return false;
  const job = await db.prepare("SELECT kind,org_id,payload,first_attempt,attempts FROM whatsapp_outbox WHERE id=? AND status='queued'").bind(id).first();
  if (!job) return false;
  let status = 'failed', providerId = null;
  if (now - job.first_attempt < 23 * 3600000) {
    const endpoint = whatsappPhoneUrl(env) + '/messages';
    try {
      const response = await (env.WHATSAPP_FETCH || fetch)(endpoint, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + env.WHATSAPP_ACCESS_TOKEN,
          'Content-Type': 'application/json'
        },
        body: job.payload,
        signal: AbortSignal.timeout(8000)
      });
      if (response.ok) {
        status = 'accepted';
        try {
          const data = await response.json();
          providerId = typeof data?.messages?.[0]?.id === 'string' ? data.messages[0].id : null;
        } catch {}
      } else if ([408, 429].includes(response.status) || response.status >= 500) {
        status = 'queued';
      }
    } catch {
      status = 'queued';
    }
  }
  const next = Date.now() + Math.min(3600000, 30000 * 2 ** Math.min(job.attempts - 1, 7));
  await db.prepare("UPDATE whatsapp_outbox SET status=?, provider_id=coalesce(?,provider_id), next_attempt=?, payload=CASE WHEN ?='queued' THEN payload ELSE NULL END WHERE id=? AND status='queued' AND attempts=?")
    .bind(status, providerId, next, status, id, job.attempts).run();
  return status === 'accepted';
}

export async function flushWhatsApp(env) {
  if (!whatsappReady(env)) return;
  const due = await env.DB.prepare("SELECT id FROM whatsapp_outbox WHERE status='queued' AND next_attempt<=? ORDER BY next_attempt,rowid LIMIT 5").bind(Date.now()).all();
  for (const row of due.results) await deliverWhatsApp(env, row.id);
}

export async function verifyWhatsAppSignature(raw, header, secret) {
  if (!secret || !header || !header.startsWith('sha256=')) return false;
  const provided = header.slice('sha256='.length).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(provided)) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(raw))), x => x.toString(16).padStart(2, '0')).join('');
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  return diff === 0;
}

export async function processWhatsAppWebhook(env, payload) {
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const item of changes) {
      const statuses = Array.isArray(item?.value?.statuses) ? item.value.statuses : [];
      for (const update of statuses) {
        if (typeof update?.id !== 'string' || !update.id) continue;
        if (update.status === 'delivered' || update.status === 'read') {
          await env.DB.prepare("UPDATE whatsapp_outbox SET status='delivered' WHERE provider_id=? AND status='accepted'").bind(update.id).run();
        } else if (update.status === 'failed') {
          await env.DB.prepare("UPDATE whatsapp_outbox SET status='failed' WHERE provider_id=? AND status='accepted'").bind(update.id).run();
        }
      }
    }
  }
}
