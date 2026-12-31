const PENDING_KEY = 'joyful-2027-pending';
const COOLDOWN = 60_000;

// Keep only the destination and timing in this tab, never the code.
export function clearPendingSignIn() {
  try { sessionStorage.removeItem(PENDING_KEY); } catch { /* Storage can be restricted. */ }
}

function restoreRequest() {
  try {
    const request = JSON.parse(sessionStorage.getItem(PENDING_KEY));
    if (typeof request?.email === 'string' && request.at <= Date.now() &&
        request.at > Date.now() - 3_600_000) return request;
  } catch { /* Sign-in also works without tab storage. */ }
  clearPendingSignIn();
  return null;
}

export function normalizeCode(text) {
  return text.replace(/[\s\u2010-\u2015-]/g, '');
}

function rateLimited(error) {
  return error?.status === 429 ||
    ['over_email_send_rate_limit', 'over_request_rate_limit'].includes(error?.code);
}

export function errorText(error, verifying) {
  if (rateLimited(error)) return verifying
    ? 'Too many attempts. Wait a minute before trying the latest code again.'
    : 'Too many sign-in emails requested. Check your inbox and spam folder, or wait before resending.';
  if (error?.code === 'otp_disabled') return 'Email codes are currently unavailable. Try the sign-in link in the browser that requested it.';
  if (error?.code === 'otp_expired') {
    return 'That code is invalid, expired or already used. Check your latest email or request a new one.';
  }
  if (['email_address_invalid','validation_failed'].includes(error?.code) && !verifying) {
    return 'Check your email address for typos and try again.';
  }
  if (error?.name === 'AuthRetryableFetchError' || error?.status === 0 || error instanceof TypeError) {
    return 'We couldn’t connect. Check your internet connection and try again.';
  }
  if (error?.status >= 500) return 'The sign-in service is temporarily unavailable. Please try again in a few minutes.';
  return verifying
    ? 'We couldn’t verify that code. Check the email address and enter the latest code.'
    : 'We couldn’t send a sign-in email. Check the address and try again in a few minutes.';
}

export function setupSignIn({ login, verify, loginError }) {
  const el = id => document.getElementById(id);
  // Older Pages HTML can be cached while the new modules are already live.
  if (!el('code-form')) {
    el('email-form').onsubmit = async event => {
      event.preventDefault();
      const button = el('login-button');
      button.disabled = true;
      try {
        const {error} = await login(el('email').value.trim());
        if (error) throw error;
        el('status').textContent = 'Open the link in your email in this browser on this device.';
      } catch (error) {
        el('status').textContent = errorText(error, false);
      } finally { button.disabled = false; }
    };
    return;
  }

  const email = el('email');
  const code = el('login-code');
  const resend = el('resend');
  const send = el('login-button');
  const confirm = el('verify-button');
  const message = el('auth-message');
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  let pending = restoreRequest();
  let busy = false;
  let timer;

  if (standalone) {
    el('home-tip').querySelector('strong').textContent = 'Sign in here on your Home Screen';
    el('browser-hint').textContent = 'No code in the email? Open the plan in Safari, request a new email there and use its link in Safari.';
  }

  function notify(text = '', problem = false) {
    message.classList.toggle('problem', problem);
    message.textContent = text;
    if (problem) message.scrollIntoView({block:'nearest'});
  }

  function secondsLeft() {
    if (pending?.email.toLowerCase() !== email.value.trim().toLowerCase()) return 0;
    return Math.max(0, Math.ceil((pending.at + COOLDOWN - Date.now()) / 1000));
  }

  function refresh() {
    clearTimeout(timer);
    const seconds = secondsLeft();
    const waiting = seconds ? 'Resend in ' + seconds + 's' : '';
    send.disabled = resend.disabled = Boolean(busy) || seconds > 0;
    send.textContent = busy === 'send' ? 'Sending…' : waiting || 'Send sign-in email';
    resend.textContent = busy === 'send' ? 'Sending…' : waiting || 'Resend email';
    confirm.textContent = busy === 'verify' ? 'Signing in…' : 'Sign in';
    for (const field of [email, code, confirm, el('guest'), el('change-email'), el('have-code')]) {
      field.disabled = Boolean(busy);
    }
    if (seconds) timer = setTimeout(refresh, 1000);
  }

  function showCode() {
    el('request-step').hidden = true;
    el('verify-step').hidden = false;
    el('sent-address').textContent = email.value.trim();
    code.value = '';
    code.removeAttribute('aria-invalid');
    notify();
    refresh();
    code.focus({preventScroll:true});
  }

  function rememberRequest(address) {
    pending = {email:address, at:Date.now()};
    try { sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending)); } catch { /* In-memory fallback. */ }
  }

  async function requestEmail() {
    if (busy || secondsLeft()) return;
    const address = email.value.trim();
    const isResend = !el('verify-step').hidden;
    busy = 'send';
    notify();
    refresh();
    try {
      const {error} = await login(address);
      if (error) throw error;
      rememberRequest(address);
      busy = false;
      showCode();
      if (isResend) notify('New email sent. Use the latest code or link.');
    } catch (error) {
      if (rateLimited(error)) {
        rememberRequest(address);
        showCode();
      }
      notify(errorText(error, false), true);
    } finally {
      busy = false;
      refresh();
    }
  }

  el('email-form').onsubmit = event => {
    event.preventDefault();
    if (busy) return;
    if (event.submitter === el('have-code')) showCode();
    else requestEmail();
  };
  resend.onclick = requestEmail;
  el('change-email').onclick = () => {
    el('verify-step').hidden = true;
    el('request-step').hidden = false;
    code.value = '';
    notify();
    refresh();
    email.focus();
    email.select();
  };
  email.oninput = () => { notify(); refresh(); };
  code.oninput = () => {
    const digits = normalizeCode(code.value);
    if (digits !== code.value) code.value = digits;
    code.removeAttribute('aria-invalid');
    notify();
  };
  el('code-form').onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    const token = normalizeCode(code.value);
    // Supabase email OTP length is configurable from six to ten digits.
    if (!/^\d{6,10}$/.test(token)) {
      code.setAttribute('aria-invalid','true');
      notify('Enter all the digits from the code in your latest email.', true);
      code.select();
      return;
    }
    busy = 'verify';
    notify();
    refresh();
    try {
      const {data, error} = await verify(email.value.trim(), token);
      if (error || !data?.session) throw error;
      // The existing auth state listener reloads once the session is saved.
      code.value = '';
      clearPendingSignIn();
      notify('Signed in. Opening your plan…');
    } catch (error) {
      busy = false;
      refresh();
      if (error?.code === 'otp_expired') {
        code.setAttribute('aria-invalid','true');
        code.select();
      }
      notify(errorText(error, true), true);
    }
  };

  // iOS can pause timers while the reader switches to Mail.
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  if (pending) {
    email.value = pending.email;
    showCode();
  } else refresh();
  if (loginError) notify('This link didn’t work. Try the code from your latest email or request a new email.', true);
}
