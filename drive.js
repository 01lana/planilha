/* Guarda os dados neste aparelho e em um arquivo oculto do Google Drive da própria pessoa.
   Não há servidor do PlanilhA: o navegador fala direto com o Google. */
(() => {
const ID = (window.PLANILHA?.CLIENT_ID || '').trim(), TESTE = !ID, ESCOPO = 'https://www.googleapis.com/auth/drive.appdata';
const K = 'planilha:', AQUI = location.origin + location.pathname.replace(/index\.html$/, ''), API = 'https://www.googleapis.com/';
const le = k => { try { return JSON.parse(localStorage.getItem(K + k)); } catch { return null; } };
const poe = (k, v) => v == null ? localStorage.removeItem(K + k) : localStorage.setItem(K + k, JSON.stringify(v));

/* volta do login: o endereço é limpo antes de qualquer outra coisa */
let erroLogin = '', acabou = false;
if (location.hash.length > 1) {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.has('access_token') || h.has('error')) {
    history.replaceState(null, '', AQUI);
    const esperado = le('estado'); poe('estado', null);
    if (!esperado || h.get('state') !== esperado.s) erroLogin = 'O login não foi concluído. Tente de novo.';
    else if (h.has('error')) erroLogin = esperado.mudo ? '' : h.get('error') === 'access_denied' ? 'Você não autorizou o acesso. Sem ele, o app não consegue guardar seus gastos.' : 'O Google não concluiu o login. Tente de novo.';
    else if (!(h.get('scope') || '').split(' ').includes(ESCOPO)) erroLogin = 'Faltou marcar a permissão do Google Drive. Entre de novo e deixe a caixinha marcada.';
    else { poe('token', { t: h.get('access_token'), ate: Date.now() + (+h.get('expires_in') || 3600) * 1000 - 60000 }); acabou = true; }
  }
}
let est = le('dados') || { dono: '', docs: {}, sujo: false };
const token = () => { const x = le('token'); return x && x.ate > Date.now() ? x.t : null; };
const ouvintes = new Set(), dispara = () => { for (const f of [...ouvintes]) f(); };
const status = { txt: '', precisa: false }, avisaStatus = () => dispatchEvent(new Event('planilha-status'));
const poeStatus = (txt, precisa = false) => { status.txt = txt; status.precisa = precisa; avisaStatus(); };

function entrar(mudo) {
  const s = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
  poe('estado', { s, mudo: !!mudo });
  const q = new URLSearchParams({ client_id: ID, redirect_uri: AQUI, response_type: 'token', scope: ESCOPO, state: s });
  if (mudo) q.set('prompt', 'none'); else if (!est.dono) q.set('prompt', 'select_account');
  if (est.dono) q.set('login_hint', est.dono);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
}
async function g(url, o = {}) {
  const t = token(); if (!t) throw Error('login');
  const r = await fetch(API + url, { ...o, headers: { ...(o.headers || {}), Authorization: 'Bearer ' + t } });
  if (r.status === 401) { poe('token', null); throw Error('login'); }
  if (!r.ok) throw Error('drive ' + r.status);
  return r;
}
/* junta duas cópias: para cada item, vale a mudança mais recente */
const junta = (a, b) => { const o = { ...a }; for (const k in b) if (b[k] && typeof b[k].t === 'number' && (!o[k] || b[k].t > o[k].t)) o[k] = b[k]; return o; };
const igual = (a, b) => { const x = Object.keys(a), y = Object.keys(b); return x.length === y.length && x.every(k => b[k] && a[k].t === b[k].t); };
const salvaLocal = () => poe('dados', est);

let rodando = null, denovo = false, tempo, trocou = false;
async function sincroniza() {
  if (TESTE) return;
  if (rodando) { denovo = true; return rodando; }
  rodando = (async () => {
    do {
      denovo = false;
      const eu = (await (await g('drive/v3/about?fields=user(emailAddress)')).json()).user?.emailAddress || '';
      if (est.dono && eu && est.dono !== eu) {
        if (est.sujo && !confirm(`Há gastos de ${est.dono} ainda não enviados ao Drive. Trocar para ${eu} apaga essa parte deste aparelho. Continuar?`)) { poe('token', null); throw Error('conta'); }
        est = { dono: '', docs: {}, sujo: false }; trocou = true;
      }
      const fs = (await (await g("drive/v3/files?spaces=appDataFolder&orderBy=createdTime&fields=files(id)&q=" + encodeURIComponent("name='planilha.json'"))).json()).files || [];
      let nuvem = {};
      for (const f of fs) { const j = await (await g(`drive/v3/files/${f.id}?alt=media`)).json(); if (j?.docs) nuvem = junta(nuvem, j.docs); }
      const antes = est.docs, tudo = junta(antes, nuvem); est.docs = tudo; est.dono = eu || est.dono;
      const mudou = !igual(antes, tudo); salvaLocal(); if (mudou) dispara();
      if (!igual(tudo, nuvem) || fs.length !== 1) {
        const corpo = JSON.stringify({ app: 'PlanilhA', v: 1, docs: tudo });
        if (fs.length) { await g(`upload/drive/v3/files/${fs[0].id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: corpo }); for (const f of fs.slice(1)) await g('drive/v3/files/' + f.id, { method: 'DELETE' }); }
        else { const b = 'planilha' + Date.now(); await g('upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: 'planilha.json', parents: ['appDataFolder'] })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${corpo}\r\n--${b}--` }); }
      }
      if (igual(est.docs, tudo)) { est.sujo = false; salvaLocal(); } else denovo = true;
    } while (denovo);
    if (trocou) return location.reload(); /* outra conta: recomeça sem nada da anterior na tela */
    poeStatus('Salvo no seu Google Drive');
  })();
  try { await rodando; } catch (e) {
    if (e.message === 'login') poeStatus('Falta enviar ao Google Drive', true);
    else if (e.message === 'conta') poeStatus('Entre com a conta de antes para enviar os gastos', true);
    else poeStatus(est.dono ? 'Salvo neste aparelho. Vai para o Drive quando a internet voltar.' : 'Não consegui falar com o Google Drive. Confira a internet.', !est.dono);
    throw e;
  } finally { rodando = null; }
}
const agenda = (ms = 1500) => { clearTimeout(tempo); tempo = setTimeout(() => sincroniza().catch(() => {}), ms); };
addEventListener('online', () => agenda(200));
document.addEventListener('visibilitychange', () => { if (est.dono && (est.sujo || document.visibilityState === 'visible')) agenda(0); });

/* banco com a mesma forma que o app já usa */
const curto = p => p.replace(/^data\/users\/[^/]+\/lists\//, '');
const foto = k => ({ id: k.split('/').pop(), exists: est.docs[k]?.d != null, data: () => est.docs[k]?.d, metadata: { fromCache: false } });
const grava = (k, d) => {
  const velho = est.docs[k], sujo = est.sujo; est.docs = { ...est.docs, [k]: { t: Math.max(Date.now(), (velho?.t || 0) + 1), d } }; est.sujo = !TESTE;
  try { salvaLocal(); } catch (e) { if (velho) est.docs[k] = velho; else delete est.docs[k]; est.sujo = sujo; throw e; }
  dispara(); if (!TESTE) { if (token()) agenda(); else poeStatus(navigator.onLine ? 'Falta enviar ao Google Drive' : 'Salvo neste aparelho. Vai para o Drive quando a internet voltar.', navigator.onLine); }
};
const liga = (f, le) => { const x = () => f(le()); ouvintes.add(x); queueMicrotask(x); return () => ouvintes.delete(x); };
const db = {
  doc: p => { const k = curto(p); return { set: async v => grava(k, v), delete: async () => { if (est.docs[k]) grava(k, null); }, onSnapshot: f => liga(f, () => foto(k)) }; },
  collection: p => { const k = curto(p) + '/'; return { onSnapshot: f => liga(f, () => ({ docs: Object.keys(est.docs).filter(x => x.startsWith(k) && est.docs[x].d != null).map(foto), metadata: { fromCache: false } })) }; }
};
let pronto; const espera = new Promise(o => pronto = o);
window.Planilha = {
  TESTE, status, entrar: () => entrar(false), get erro() { return erroLogin; }, get dono() { return est.dono; }, get sujo() { return est.sujo; }, sincroniza,
  sair() { for (const k of ['dados', 'token', 'estado', 'renova']) poe(k, null); location.replace(AQUI); }
};
window.claude = { use: async n => {
  if (n === 'db') { await espera; return db; }
  if (n === 'user') return { id: async () => 'eu' };
  if (n === 'downloads') return { save: async ({ filename, data }) => {
    const f = new File([data], filename, { type: 'text/csv;charset=utf-8' });
    if (/iPhone|iPad|Android/i.test(navigator.userAgent) && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') throw e; } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } };
  return null;
} };
window.Planilha.comeca = async () => {
  if (TESTE) { poeStatus('Modo de teste: tudo fica só neste aparelho'); pronto(); return 'ok'; }
  if (est.dono) {
    if (!token() && navigator.onLine && !erroLogin && !acabou && Date.now() - (le('renova') || 0) > 6e5) { poe('renova', Date.now()); entrar(true); return 'indo'; }
    pronto(); if (token()) agenda(0); else poeStatus(navigator.onLine ? 'Entre de novo para enviar ao Google Drive' : 'Sem internet. Salvo neste aparelho.', navigator.onLine); return 'ok';
  }
  if (!token()) return 'login';
  try { await sincroniza(); pronto(); return 'ok'; } catch { erroLogin = erroLogin || 'Não consegui abrir seu Google Drive. Confira a internet e tente de novo.'; return 'login'; }
};
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
