import { accountStore } from './storage.mjs';
import { startApp } from './app.mjs?v=2';

const supabaseUrl = "https://myyyleiqgwjopwwoqauz.supabase.co";
const supabaseKey = "sb_publishable_AaHxeJl-Wc1V6ZmaxlaR6w_wE-bWJ3S";
const client = window.supabase?.createClient(supabaseUrl, supabaseKey, {
  auth: {
    storageKey: 'joyful-2027-auth',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce'
  }
});

if (!client) {
  document.getElementById('status').textContent = 'Sign-in could not load. Please check your connection and refresh.';
} else {
  const redirect = new URL('./', location.href).href;
  const linkCallback = new URL(location.href).searchParams.has('code');
  const loginError = /[?#&]error=/.test(location.search + location.hash);
  const { data: { session }, error } = await client.auth.getSession();
  const id = session?.user.id;
  client.auth.onAuthStateChange((event, next) => {
    if (next?.user.id !== id) location.reload();
  });
  if (linkCallback || loginError) history.replaceState(null, '', redirect);

  startApp({
    store: accountStore(client, id),
    signedIn: Boolean(id),
    loginError: error || loginError || (linkCallback && !session),
    login: email => client.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } }),
    verify: (email, token) => client.auth.verifyOtp({ email, token, type: 'email' }),
    logout: () => client.auth.signOut({ scope: 'local' })
  });
}
