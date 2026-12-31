// node tests/sign-in.browser.cjs /path/to/pinned-supabase.js [chromium|webkit]
// Serve production modules through local route interception. Never forward a request.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const playwright = require('playwright');
const root = path.resolve(__dirname,'..');
const file = name => path.join(root,name);
const html = fs.readFileSync(file('index.html'),'utf8');
const sdk = fs.readFileSync(process.argv[2]);
assert.ok(html.includes('sha384-'+createHash('sha384').update(sdk).digest('base64')));
const sdkURL = html.match(/src="([^"]*supabase\.js)"/)[1];
const base = 'https://allisonjoyful.github.io/bible-reading-2027/';
const host = fs.readFileSync(file('main.mjs'),'utf8').match(/const supabaseUrl = "([^"]+)"/)[1];
const address = 'reader@example.invalid';
const id = 'test-user';
const storageKey = 'joyful-2027-auth';
const engine = process.argv[3] || 'chromium';
const failures=[];
const dayRows = Array.from({length:365},(_,i)=>({day_number:i+1,main_reading:'Genesis 1',supplemental_reading:'Psalm 1'}));
const session = label => ({user:{id,email:address},access_token:label,refresh_token:'test-only',token_type:'bearer',
  expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600});
const wait = (p,id) => p.waitForSelector('#'+id);
async function device(browser,label,standalone=false,existing=false) {
  const p=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  p.setDefaultTimeout(7000);
  const state={p,label,sends:0,verifies:[],exchanges:0,reads:0,signouts:0};
  await p.clock.install({time:new Date()});
  await p.addInitScript(({standalone,existing,storageKey,s})=>{
    if(standalone)Object.defineProperty(navigator,'standalone',{value:true});
    if(existing&&!localStorage.getItem(storageKey))localStorage.setItem(storageKey,JSON.stringify(s));
  },{standalone,existing,storageKey,s:session(label)});
  p.on('pageerror',e=>failures.push(e.message));
  await p.route('**/*',async route=>{
    const req=route.request(), u=new URL(req.url()), method=req.method(), url=u.href;
    const headers={'access-control-allow-origin':'*'};
    const reply=(json,status=200)=>route.fulfill({json,status,headers});
    try {
      if(url.startsWith(base)){
        const name=u.pathname.slice(new URL(base).pathname.length)||'index.html';
        assert.ok(['index.html','app.mjs','main.mjs','storage.mjs','plan.mjs','reveal.mjs','sign-in.mjs','style.css','book.svg'].includes(name));
        return route.fulfill({path:file(name),...(name.endsWith('.mjs')?{contentType:'text/javascript'}:{})});
      }
      if(url===sdkURL)return route.fulfill({body:sdk,contentType:'text/javascript',headers});
      assert.equal(u.origin,host);
      if(u.pathname==='/auth/v1/otp'){
        assert.equal(method,'POST');
        assert.equal(u.searchParams.get('redirect_to'),base);
        assert.ok(req.postDataJSON().code_challenge);
        assert.equal(req.postDataJSON().email,address);
        state.sends++;
        if(state.throttle)return reply({error_code:'over_email_send_rate_limit',msg:'limited'},429);
        return reply({});
      }
      if(u.pathname==='/auth/v1/logout'){
        assert.equal(method,'POST');
        assert.equal(u.searchParams.get('scope'),'local');
        assert.equal(req.headers().authorization, 'Bearer '+label);
        state.signouts++;
        return route.fulfill({status:204,headers});
      }
      if(u.pathname==='/auth/v1/token'){
        assert.equal(method,'POST');
        assert.equal(u.searchParams.get('grant_type'),'pkce');
        assert.ok(req.postDataJSON().code_verifier);
        state.exchanges++;
        return reply(session(label));
      }
      if(u.pathname==='/auth/v1/verify'){
        assert.equal(method,'POST');
        const body=req.postDataJSON();
        assert.equal(body.email,address);
        assert.equal(body.type,'email');
        state.verifies.push(body.token);
        if(body.token!=='01234567')return reply({error_code:'otp_expired',msg:'expired'},403);
        return reply(session(label));
      }
      assert.equal(method,'GET','No writes permitted');
      if(u.pathname==='/rest/v1/days_2027')return reply(dayRows);
      assert.equal(u.searchParams.get('user_id'),'eq.'+id);
      if(u.pathname==='/rest/v1/reading_plan_settings'){
        assert.equal(u.searchParams.get('plan_year'),'eq.2027');
        return reply([{start_date:'2027-01-01',last_viewed_day:23}]);
      }
      assert.equal(u.pathname,'/rest/v1/progress_2027');
      state.reads++;
      return reply([{day_number:23,reading_key:'GEN.1',completed:true}]);
    }catch(e){failures.push(e.message);return route.abort()}
  });
  await p.goto(base);
  await wait(p,existing?'reader':'email-form');
  return state;
}

async function send({p}){
  await p.fill('#email',address);
  await p.click('#login-button');
  await wait(p,'code-form');
}
async function checkAccount({p,label}){
  await wait(p,'reader');
  assert.equal(await p.textContent('#day-title'),'Day 23');
  assert.equal(await p.locator('#main-reading input:checked').count(),1);
  assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).access_token,storageKey),label);
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('joyful-2027-pending')),null);
}
async function test(browser){
  const old=await device(browser,'existing',false,true);
  await checkAccount(old);
  assert.equal(old.sends,0);
  const safari=await device(browser,'browser');
  await send(safari);
  assert.ok(await safari.p.isVisible('#browser-hint'));
  await safari.p.goto(base+'?code=sample');
  await checkAccount(safari);
  assert.equal(safari.exchanges,1);
  assert.equal(safari.p.url(),base);
  console.log(engine,'existing session and Safari-style PKCE callback passed');

  const app=await device(browser,'home-screen',true);
  const {p}=app;
  await send(app);
  assert.equal(await p.getAttribute('#login-code','autocomplete'),'one-time-code');
  assert.equal(await p.getAttribute('#login-code','inputmode'),'numeric');
  assert.match(await p.textContent('#browser-hint'), /No code.*Safari/);
  assert.ok(await p.isDisabled('#resend'));
  assert.match(await p.textContent('#resend'),/Resend in \d+s/);
  await p.reload();await wait(p,'code-form');
  assert.ok(await p.isDisabled('#resend'));
  await p.clock.fastForward(61000);
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await p.click('#resend');
  await p.waitForFunction(()=>document.querySelector('#auth-message').textContent.includes('New email'));
  assert.equal(app.sends,2);
  assert.ok(await p.isDisabled('#resend'));
  await p.click('#change-email');
  assert.ok(await p.isDisabled('#login-button'));
  await p.click('#have-code');
  await p.fill('#login-code','12a456');
  await p.click('#verify-button');
  assert.match(await p.textContent('#auth-message'),/digits/);
  assert.equal(app.verifies.length,0);
  await p.fill('#login-code','123456');
  await p.click('#verify-button');
  await p.waitForFunction(()=>document.querySelector('#auth-message').textContent.includes('expired'));
  await p.locator('#login-code').selectText();
  if(engine==='chromium'){
    // Exercise native clipboard paste into the actual input field.
    await p.locator('#login-code').fill('0123 4567');
    await p.locator('#login-code').selectText();
    await p.keyboard.press('Control+c');
    await p.locator('#login-code').fill('');
    await p.keyboard.press('Control+v');
  } else await p.keyboard.insertText('0123 4567');
  assert.equal(await p.inputValue('#login-code'),'01234567');
  assert.equal(await p.evaluate(()=>JSON.stringify(sessionStorage).includes('01234567')),false);
  await p.click('#verify-button');
  await checkAccount(app);
  assert.deepEqual(app.verifies,['123456','01234567']);
  assert.equal(app.exchanges,0);
  for (const device of [app,safari,old]) {
    await device.p.reload();
    await checkAccount(device);
  }
  console.log(engine,'Home Screen code, reload, cooldown, invalid and expired codes, grouped input, independent sessions and progress passed');
  for (const [current,others] of [[app,[safari,old]],[safari,[old]]]) {
    await current.p.click('#sign-out');
    await wait(current.p,'email-form');
    assert.equal(current.signouts,1);
    assert.equal(await current.p.evaluate(k=>localStorage.getItem(k),storageKey),null);
    for(const other of others){
      assert.equal(other.signouts,0);
      await other.p.reload();
      await checkAccount(other);
    }
    console.log(engine, current.label, 'POST logout scope=local only on the selected session, other sessions intact');
  }
  const limited=await device(browser,'limited');
  limited.throttle=true;
  await send(limited);
  assert.ok(await limited.p.isDisabled('#resend'));
  assert.match(await limited.p.textContent('#auth-message'),/Too many/);
  await limited.p.click('#change-email');
  await limited.p.fill('#email','corrected@example.invalid');
  assert.ok(await limited.p.isEnabled('#login-button'));
  assert.deepEqual(failures,[]);
  console.log(engine,'throttling and corrected email passed, no network forwarding or database writes');
}
(async()=>{
  const browser=await playwright[engine].launch(engine==='chromium'?{executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']}:{});
  try {await test(browser)} finally {await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,350),failures);process.exitCode=1});
