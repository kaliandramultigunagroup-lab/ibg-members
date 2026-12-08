import {endpoint, publicKey} from './config.js';

const el = id => document.getElementById(id);
const sessionKey = 'ibg.membership.session.v1';
const callback = new URLSearchParams(location.hash.slice(1));
let token = callback.get('access_token') || sessionStorage.getItem(sessionKey);
const callbackError = callback.get('error_description');
if (location.hash) history.replaceState(null, '', location.pathname + location.search);
if (token) sessionStorage.setItem(sessionKey, token);

function clearInvite() {
  el('invite').hidden = true;
  el('invite').removeAttribute('href');
}
function signedOut() {
  token = null;
  sessionStorage.removeItem(sessionKey);
  clearInvite();
  el('account').hidden = true;
  el('auth').hidden = false;
  el('application').reset();
}
async function api(path, options = {}) {
  const headers = {apikey:publicKey, 'Content-Type':'application/json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(endpoint + path, {...options, headers, cache:'no-store'});
  if (res.status === 401 && token) {
    signedOut();
    throw new Error('Sesi berakhir. Minta tautan masuk baru.');
  }
  if (!res.ok) {
    const msg = {429:'Permintaan terlalu sering. Coba lagi nanti.',409:'Profil sudah diajukan. Klik Periksa status.'};
    throw new Error(msg[res.status] || 'Permintaan belum berhasil. Coba kembali atau hubungi administrator IBG.');
  }
  const body = await res.text();
  return body ? JSON.parse(body) : null;
}
async function refresh() {
  clearInvite();
  el('application').hidden = true;
  el('status').hidden = true;
  const user = await api('/auth/v1/user');
  el('identity').textContent = user.email;
  el('auth').hidden = true;
  el('account').hidden = false;
  const rows = await api('/rest/v1/ibg_member_applications?select=status');
  if (!rows.length) {
    el('application').hidden = false;
    return;
  }
  const status = rows[0].status;
  const copy = {
    pending:['Menunggu verifikasi','Tim IBG sedang meninjau profil bisnis Anda. Kembali ke halaman ini untuk mengecek hasilnya.'],
    declined:['Pengajuan belum disetujui','Hubungi administrator IBG melalui halaman utama untuk menanyakan hasil peninjauan.'],
    approved:['Keanggotaan disetujui','Gunakan undangan ini untuk bergabung ke grup WhatsApp IBG.']
  };
  const [heading,detail] = copy[status];
  el('heading').textContent = heading;
  el('detail').textContent = detail;
  el('status').hidden = false;
  if (status === 'approved') {
    const invites = await api('/rest/v1/ibg_member_invitation?select=invite_url');
    if (!invites.length) throw new Error('Undangan belum tersedia. Hubungi administrator IBG.');
    const url = new URL(invites[0].invite_url);
    if (url.origin !== 'https://chat.whatsapp.com') throw new Error('Hubungi administrator untuk undangan aktif.');
    el('invite').href = url.href;
    el('invite').hidden = false;
  }
}
async function run(task) {
  const buttons = Array.from(document.querySelectorAll('button'));
  if (buttons.some(b => b.disabled)) return;
  buttons.forEach(b => b.disabled = true);
  el('message').textContent = '';
  try { await task(); }
  catch(e) { el('message').textContent = e.message; }
  finally { buttons.forEach(b => b.disabled = false); }
}
el('auth').onsubmit = event => {
  event.preventDefault();
  run(async () => {
    const redirect = encodeURIComponent(location.origin + location.pathname);
    await api('/auth/v1/otp?redirect_to=' + redirect, {method:'POST',body:JSON.stringify({email:el('auth').elements.email.value.trim(),create_user:true})});
    el('message').textContent = 'Periksa inbox dan folder spam. Buka tautan masuk untuk melanjutkan.';
  });
};
el('application').onsubmit = event => {
  event.preventDefault();
  run(async () => {
    const profile = Object.fromEntries(Array.from(new FormData(el('application')), ([k,v]) => [k,v.trim()]));
    if (Object.entries(profile).some(([k,v]) => k !== 'website' && !v)) throw new Error('Lengkapi semua kolom wajib.');
    await api('/rest/v1/ibg_member_applications',{method:'POST',body:JSON.stringify({profile})});
    await refresh();
  });
};
el('refresh').onclick = () => run(refresh);
el('logout').onclick = () => run(async () => {
  try { await api('/auth/v1/logout?scope=local',{method:'POST'}); }
  finally { signedOut(); }
});
if (token) run(refresh);
else if (callbackError) el('message').textContent = 'Tautan masuk sudah kedaluwarsa atau tidak valid. Minta tautan baru.';
