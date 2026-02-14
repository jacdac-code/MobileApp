const form = document.querySelector('#sms-form');
const messageInput = document.querySelector('#message');
const sendBtn = document.querySelector('#send-btn');
const charCount = document.querySelector('#char-count');
const statusEl = document.querySelector('#status');
const modeEl = document.querySelector('#mode');
const recipientEl = document.querySelector('#recipient');
const activityEl = document.querySelector('#activity');

const MAX_CHARS = 1000;

init();

function init() {
  messageInput.addEventListener('input', updateCharCount);
  form.addEventListener('submit', onSubmit);
  updateCharCount();
  refreshHealth();
}

function updateCharCount() {
  charCount.textContent = `${messageInput.value.length} / ${MAX_CHARS}`;
}

async function onSubmit(event) {
  event.preventDefault();

  const message = messageInput.value.trim();
  if (!message) {
    showStatus('Please type a message first.', true);
    return;
  }

  toggleSending(true);
  showStatus('Sending message...', false);

  try {
    const response = await fetch('/api/send-sms', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ message })
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.error || 'Could not send SMS');
    }

    showStatus(`Sent successfully (${data.result.provider})`, false, true);
    form.reset();
    updateCharCount();
    refreshHealth();
  } catch (error) {
    showStatus(error.message || 'Failed to send message', true);
  } finally {
    toggleSending(false);
  }
}

async function refreshHealth() {
  try {
    const response = await fetch('/api/health');
    const data = await response.json();

    modeEl.textContent = String(data.mode || 'unknown').toUpperCase();
    recipientEl.textContent = data.hasRecipient ? 'Configured' : 'Missing .env value';

    const list = Array.isArray(data.recentActivity) ? data.recentActivity : [];
    renderActivity(list);
  } catch {
    modeEl.textContent = 'Unavailable';
    recipientEl.textContent = 'Unavailable';
    activityEl.innerHTML = '<li>Unable to load activity.</li>';
  }
}

function renderActivity(items) {
  if (!items.length) {
    activityEl.innerHTML = '<li>No messages sent yet.</li>';
    return;
  }

  activityEl.innerHTML = items
    .map((item) => {
      const timestamp = formatDate(item.at);
      return `<li><strong>${escapeHtml(item.preview)}</strong><br>${timestamp} • ${item.mode} • ${item.to}</li>`;
    })
    .join('');
}

function showStatus(message, isError = false, isSuccess = false) {
  statusEl.textContent = message;
  statusEl.classList.remove('error', 'success');
  if (isError) statusEl.classList.add('error');
  if (isSuccess) statusEl.classList.add('success');
}

function toggleSending(isSending) {
  sendBtn.disabled = isSending;
  sendBtn.textContent = isSending ? 'Sending...' : 'Send SMS';
}

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  return date.toLocaleString();
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
