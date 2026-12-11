import { renderBulletin } from './bulletin.js';
import { downloadPageEvidence, recordEvidence } from './src/handover/pageEvidence';

const SAVED_KEY = 'field-bulletin';
const DEFAULT_BULLETIN = '<p>北岭步道开放</p>';
const draft = document.querySelector('#draft');
const article = document.querySelector('#published');
const saved = localStorage.getItem(SAVED_KEY);
draft.value = saved ?? DEFAULT_BULLETIN;
renderBulletin(article, draft.value);
recordEvidence('opened');
// 只有本机确实保存过、且这次重新打开读到的是保存内容，才算“保存后能重新打开”。
if (saved !== null && draft.value === saved) recordEvidence('reopened');
document.querySelector('#export-evidence').addEventListener('click', () => downloadPageEvidence());
document.querySelector('#save').addEventListener('click', () => {
  localStorage.setItem(SAVED_KEY, draft.value);
  renderBulletin(article, draft.value);
  recordEvidence('saved');
});
