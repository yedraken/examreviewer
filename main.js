// Entry point: wire capabilities, load the vault, register views and global keys.
import { C, use, loadAll, initFsrs, setStatus, registerViews, route, S, toast } from './core.js';
import { viewHome } from './home.js';
import { viewAdd } from './add.js';
import { viewStudio } from './studio.js';
import { viewQueue } from './queue.js';
import { viewTopics, viewTopic } from './topics.js';
import { viewTools } from './tools.js';
import { openPalette, toggleReference, openReference } from './palette.js';
import { looksLikePacket, offerImport } from './bridge.js';
import { convertField } from './ui.js';
import { viewTray, viewFlag } from './cards.js';
import { viewMaths } from './maths.js';
import { detectLocalServer, SANDBOX } from './ai.js';

import { viewPractice, viewSolve } from './practice.js';
registerViews({ practice: viewPractice, solve: viewSolve, maths: viewMaths, home: viewHome, add: viewAdd, studio: viewStudio, queue: viewQueue, topics: viewTopics, topic: viewTopic, tools: viewTools, tray: viewTray, flag: viewFlag });
addEventListener('hashchange', route);

addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
  if (e.key === '?' && !e.target.closest?.('input,textarea,select,math-field,[contenteditable]')) { e.preventDefault(); toggleReference(); }
});
// A Step 1 sync packet pasted anywhere is offered for import.
addEventListener('paste', (e) => {
  const text = e.clipboardData?.getData('text/plain');
  if (text && looksLikePacket(text)) { e.preventDefault(); e.stopImmediatePropagation(); offerImport(text); }
}, true);
document.getElementById('search-btn')?.addEventListener('click', openPalette);

// Maths key row above the on-screen keyboard (touch screens), for any text field that takes maths.
{
  const KEYS = ['(', ')', '^', '_', '/', '√', 'π', 'θ', '∞', '≤', '≥', '≠', '→', '±', '∫', '∑', '|', '!'];
  const row = document.createElement('div');
  row.className = 'keyrow'; row.hidden = true; row.setAttribute('role', 'toolbar'); row.setAttribute('aria-label', 'Maths keys');
  let target = null;
  const press = (k) => {
    if (!target) return;
    if (k === 'tex') convertField(target);
    else { target.setRangeText(k, target.selectionStart, target.selectionEnd, 'end'); target.dispatchEvent(new Event('input', { bubbles: true })); }
  };
  for (const k of [...KEYS, 'tex']) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = k === 'tex' ? '→ LaTeX' : k; if (k === 'tex') b.className = 'conv';
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); press(k); });
    row.append(b);
  }
  document.body.append(row);
  const coarse = matchMedia('(pointer: coarse)');
  const place = () => { const vv = window.visualViewport; if (vv) row.style.bottom = Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + 'px'; };
  window.visualViewport?.addEventListener('resize', place);
  window.visualViewport?.addEventListener('scroll', place);
  document.addEventListener('focusin', (e) => { if (coarse.matches && e.target.matches?.('.la textarea')) { target = e.target; row.hidden = false; place(); } });
  document.addEventListener('focusout', (e) => { if (e.target === target) setTimeout(() => { if (document.activeElement !== target) { row.hidden = true; target = null; } }, 120); });
}
document.getElementById('ref-btn')?.addEventListener('click', toggleReference);
addEventListener('edr:syntax', () => openReference('', 'syntax'));
const online = () => document.body.classList.toggle('offline', !navigator.onLine);
addEventListener('online', () => { online(); toast(SANDBOX ? 'Back online. Claude features are available again.' : 'Back online. AI features are available again.'); });
addEventListener('offline', () => { online(); toast('Offline — reviewing, capture and editing still work.'); });

{
  online();
  route();
  (async () => {
    const [db, user, sample, assets, downloads] = await Promise.all(['db', 'user', 'sample', 'assets', 'downloads'].map(use));
    if (!SANDBOX) await detectLocalServer();
    Object.assign(C, { db, user, sample, assets, downloads });
    C.uid = user ? await user.id().catch(() => null) : null;
    if (sample) { const lim = await sample.limits().catch(() => null); C.images = !!lim?.images; }
    await loadAll();
    await initFsrs();
    setStatus(S.mode === 'db' ? 'Synced to your account' : S.offlineCopy ? 'Offline copy' : SANDBOX ? 'Saved in this browser' : 'Local copy · saved on this computer');
    route();
  })().catch((e) => { console.error(e); setStatus('Offline mode'); route(); });
}
