import { emojis, ratingLabels, getLanguage, setLanguage, api } from './shared.js';

const copy = {
  en: {
    title: 'Feedback dashboard · GRC & BCM', loginTitle: 'A closer look.', loginDescription: 'Sign in to explore campaign feedback and see what we can do better, together.', adminCode: 'Admin code', codePlaceholder: 'Enter your admin code', signIn: 'Open dashboard', signingIn: 'Signing in…', backToSurvey: 'Back to feedback',
    dashboardEyebrow: 'LISTEN. LEARN. IMPROVE.', dashboardTitle: 'The feedback, at a glance.', dashboardDescription: 'Every response is a step toward a better campaign.', viewSurvey: 'View survey', refresh: 'Refresh', signOut: 'Sign out',
    totalResponses: 'Total responses', allFeedback: 'All campaign feedback', overallExperience: 'Overall experience', activitiesEngagement: 'Activities & engagement', averageRating: 'Average satisfaction rating', happyVisitors: 'Satisfied visitors', satisfiedNote: 'Overall rating of 4 or 5',
    overallDistribution: 'How the campaign felt', overallSubtitle: 'Overall experience · all responses', activitiesDistribution: 'How the activities landed', activitiesSubtitle: 'Activities & engagement · all responses', responsesTitle: 'The voices behind the numbers',
    exportJson: 'Export JSON', exportCsv: 'Export CSV', searchPlaceholder: 'Search feedback…', allRatings: 'All ratings', allLanguages: 'All languages', date: 'DATE', language: 'LANGUAGE', overall: 'OVERALL EXPERIENCE', activities: 'ACTIVITIES', improvement: 'IDEAS & SUGGESTIONS', ratingFilter: 'Filter overall rating', languageFilter: 'Filter language',
    previous: 'Previous', next: 'Next', footerCampaign: 'GRC & BCM CAMPAIGN', privateDashboard: 'Private feedback dashboard', loading: 'Loading your dashboard…', noResponses: 'No feedback yet. Responses will appear here once visitors complete the survey.', noMatches: 'No responses match your filters.', noComment: 'No comment',
    incorrectCode: 'That admin code isn’t correct. Please try again.', tooManyAttempts: 'Too many attempts. Please try again in five minutes.', connectionError: 'Unable to connect. Please check your connection and try again.', sessionExpired: 'Your session has ended. Please sign in again.',
    count: (start, end, total) => total ? `Showing ${start}–${end} of ${total} responses` : '0 responses',
    updated: time => `Last updated ${time} · Refreshes every 30 seconds`,
  },
  ar: {
    title: 'لوحة التقييمات · GRC & BCM', loginTitle: 'لنستمع عن قرب.', loginDescription: 'سجّل الدخول للاطلاع على آراء المشاركين وتطوير حملاتنا القادمة معًا.', adminCode: 'رمز الإدارة', codePlaceholder: 'أدخل رمز الإدارة', signIn: 'فتح لوحة التحكم', signingIn: 'جارٍ تسجيل الدخول…', backToSurvey: 'العودة إلى التقييم',
    dashboardEyebrow: 'نستمع. نتعلم. نتطور.', dashboardTitle: 'آراء المشاركين في لمحة.', dashboardDescription: 'كل مشاركة خطوة نحو حملة أفضل.', viewSurvey: 'عرض الاستبيان', refresh: 'تحديث', signOut: 'تسجيل الخروج',
    totalResponses: 'إجمالي المشاركات', allFeedback: 'جميع تقييمات الحملة', overallExperience: 'التجربة العامة', activitiesEngagement: 'الأنشطة والتفاعل', averageRating: 'متوسط تقييم الرضا', happyVisitors: 'المشاركون الراضون', satisfiedNote: 'تقييم التجربة العامة ٤ أو ٥',
    overallDistribution: 'كيف كانت تجربة الحملة؟', overallSubtitle: 'التجربة العامة · جميع المشاركات', activitiesDistribution: 'كيف كانت الأنشطة والتفاعل؟', activitiesSubtitle: 'الأنشطة والتفاعل · جميع المشاركات', responsesTitle: 'الأصوات وراء الأرقام',
    exportJson: 'تصدير JSON', exportCsv: 'تصدير CSV', searchPlaceholder: 'ابحث في التعليقات…', allRatings: 'جميع التقييمات', allLanguages: 'جميع اللغات', date: 'التاريخ', language: 'اللغة', overall: 'التجربة العامة', activities: 'الأنشطة', improvement: 'الأفكار والمقترحات', ratingFilter: 'تصفية حسب تقييم التجربة', languageFilter: 'تصفية حسب اللغة',
    previous: 'السابق', next: 'التالي', footerCampaign: 'حملة GRC & BCM', privateDashboard: 'لوحة تقييمات خاصة', loading: 'جارٍ تحميل لوحة التحكم…', noResponses: 'لا توجد تقييمات بعد. ستظهر المشاركات هنا عند إكمال الاستبيان.', noMatches: 'لا توجد مشاركات مطابقة لخيارات التصفية.', noComment: 'بدون تعليق',
    incorrectCode: 'رمز الإدارة غير صحيح. حاول مرة أخرى.', tooManyAttempts: 'محاولات كثيرة. يرجى المحاولة بعد خمس دقائق.', connectionError: 'تعذّر الاتصال. تحقق من اتصالك وحاول مرة أخرى.', sessionExpired: 'انتهت جلستك. يرجى تسجيل الدخول مجددًا.',
    count: (start, end, total) => total ? `عرض ${start}–${end} من ${total} مشاركة` : '٠ مشاركات',
    updated: time => `آخر تحديث ${time} · تحديث تلقائي كل ٣٠ ثانية`,
  },
};
let language = getLanguage();
let records = [];
let page = 0;
let lastUpdated;
let authenticated = false;
let refreshing = false;
let loginErrorKey = '';
let dashboardErrorKey = '';
const pageSize = 10;
const $ = id => document.getElementById(id);

function loginError(key = '') {
  loginErrorKey = key; $('login-error').textContent = copy[language][key] || ''; $('login-error').hidden = !key;
}
function dashboardError(key = '') {
  dashboardErrorKey = key; $('dashboard-error').textContent = copy[language][key] || ''; $('dashboard-error').hidden = !key;
}
function showLogin(error = '') {
  authenticated = false; records = [];
  $('dashboard').hidden = true; $('dashboard-loading').hidden = true; $('admin-login').hidden = false;
  $('responses-body').replaceChildren();
  loginError(error);
}

function renderDistribution(id, field) {
  const list = $(id); list.replaceChildren();
  for (let score = 5; score >= 1; score--) {
    const count = records.filter(record => record[field] === score).length;
    const percent = records.length ? Math.round(count / records.length * 100) : 0;
    const row = document.createElement('div'); row.className = 'distribution-row';
    const label = document.createElement('span'); label.className = 'distribution-label';
    const emoji = document.createElement('span'); emoji.textContent = emojis[score - 1]; emoji.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span'); text.textContent = ratingLabels[language][score - 1];
    label.append(emoji, text);
    const track = document.createElement('div'); track.className = 'bar-track';
    const bar = document.createElement('div'); bar.className = 'distribution-bar'; bar.style.transform = `scaleX(${percent / 100})`; track.append(bar);
    track.setAttribute('role', 'img'); track.setAttribute('aria-label', `${count} / ${records.length}`);
    const value = document.createElement('span'); value.className = 'distribution-percent'; value.textContent = `${percent}%`;
    row.append(label, track, value); list.append(row);
  }
}

function renderTable() {
  const search = $('search').value.trim().toLocaleLowerCase();
  const rating = Number($('rating-filter').value);
  const filterLanguage = $('language-filter').value;
  const filtered = records.filter(record => (!rating || record.overallExperience === rating)
    && (!filterLanguage || record.language === filterLanguage)
    && (!search || record.improvement.toLocaleLowerCase().includes(search)));
  page = Math.max(0, Math.min(page, Math.ceil(filtered.length / pageSize) - 1));
  const rows = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const tbody = $('responses-body'); tbody.replaceChildren();
  for (const record of rows) {
    const row = document.createElement('tr');
    const date = document.createElement('td');
    date.textContent = new Date(record.submittedAt).toLocaleDateString(language === 'ar' ? 'ar-SA' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric', calendar: 'gregory' });
    const time = document.createElement('span'); time.className = 'response-time';
    time.textContent = new Date(record.submittedAt).toLocaleTimeString(language === 'ar' ? 'ar-SA' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    date.append(time);
    const locale = document.createElement('td');
    const tag = document.createElement('span'); tag.className = 'language-tag'; tag.textContent = record.language === 'ar' ? 'العربية' : 'English'; locale.append(tag);
    row.append(date, locale);
    for (const field of ['overallExperience', 'activitiesEngagement']) {
      const td = document.createElement('td'); const wrap = document.createElement('span'); wrap.className = 'table-rating';
      const emoji = document.createElement('span'); emoji.textContent = emojis[record[field] - 1]; emoji.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span'); label.textContent = `${record[field]} / 5`; label.setAttribute('aria-label', ratingLabels[language][record[field] - 1]);
      wrap.append(emoji, label); td.append(wrap); row.append(td);
    }
    const comment = document.createElement('td'); comment.className = 'response-comment'; comment.dir = 'auto';
    comment.textContent = record.improvement || copy[language].noComment; row.append(comment); tbody.append(row);
  }
  $('empty-state').hidden = rows.length > 0;
  $('empty-message').textContent = records.length ? copy[language].noMatches : copy[language].noResponses;
  $('response-count').textContent = copy[language].count(page * pageSize + 1, Math.min((page + 1) * pageSize, filtered.length), filtered.length);
  $('previous-page').disabled = page === 0;
  $('next-page').disabled = (page + 1) * pageSize >= filtered.length;
}

function renderDashboard() {
  const count = records.length;
  $('stat-total').textContent = count.toLocaleString(language === 'ar' ? 'ar-SA' : 'en-US');
  $('stat-overall').textContent = count ? (records.reduce((sum, record) => sum + record.overallExperience, 0) / count).toFixed(1) : '—';
  $('stat-activities').textContent = count ? (records.reduce((sum, record) => sum + record.activitiesEngagement, 0) / count).toFixed(1) : '—';
  $('stat-satisfied').textContent = count ? `${Math.round(records.filter(record => record.overallExperience >= 4).length / count * 100)}%` : '—';
  renderDistribution('overall-distribution', 'overallExperience');
  renderDistribution('activities-distribution', 'activitiesEngagement');
  renderTable();
  if (lastUpdated) $('last-updated').textContent = copy[language].updated(lastUpdated.toLocaleTimeString(language === 'ar' ? 'ar-SA' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
}

function applyLanguage() {
  setLanguage(language, copy[language]); document.title = copy[language].title;
  const current = $('rating-filter').value;
  $('rating-filter').replaceChildren();
  const all = document.createElement('option'); all.value = ''; all.textContent = copy[language].allRatings; $('rating-filter').append(all);
  for (let score = 5; score >= 1; score--) {
    const option = document.createElement('option'); option.value = score; option.textContent = `${emojis[score - 1]} ${ratingLabels[language][score - 1]}`; $('rating-filter').append(option);
  }
  $('rating-filter').value = current;
  loginError(loginErrorKey); dashboardError(dashboardErrorKey);
  if (authenticated) renderDashboard();
}

async function refresh() {
  if (refreshing || !authenticated) return;
  refreshing = true; $('refresh-button').disabled = true;
  try {
    const result = await api('/api/admin/feedback');
    records = result.records.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    lastUpdated = new Date(); dashboardError(); renderDashboard();
  } catch (error) {
    if (error.status === 401) showLogin('sessionExpired');
    else dashboardError('connectionError');
  } finally { refreshing = false; $('refresh-button').disabled = false; }
}

async function openDashboard() {
  authenticated = true;
  $('admin-login').hidden = true; $('dashboard-loading').hidden = true; $('dashboard').hidden = false;
  await refresh();
  if (authenticated) $('dashboard-title').focus({ preventScroll: true });
}

document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => { language = button.dataset.language; applyLanguage(); }));
$('login-form').addEventListener('submit', async event => {
  event.preventDefault(); loginError(); $('login-button').disabled = true;
  $('login-label').textContent = copy[language].signingIn;
  try {
    await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ code: $('admin-code').value }) });
    $('admin-code').value = ''; await openDashboard();
  } catch (error) { loginError(error.status === 401 ? 'incorrectCode' : error.status === 429 ? 'tooManyAttempts' : 'connectionError'); }
  finally { $('login-button').disabled = false; $('login-label').textContent = copy[language].signIn; }
});
$('logout-button').addEventListener('click', async () => {
  $('logout-button').disabled = true;
  try { await api('/api/admin/logout', { method: 'POST', body: '{}' }); showLogin(); $('admin-code').focus(); }
  catch (error) { if (error.status === 401) showLogin(); else dashboardError('connectionError'); }
  finally { $('logout-button').disabled = false; }
});
$('refresh-button').addEventListener('click', refresh);
for (const id of ['search', 'rating-filter', 'language-filter']) $(id).addEventListener(id === 'search' ? 'input' : 'change', () => { page = 0; renderTable(); });
$('previous-page').addEventListener('click', () => { page--; renderTable(); });
$('next-page').addEventListener('click', () => { page++; renderTable(); });
applyLanguage();
$('admin-login').hidden = true;
try { await api('/api/admin/session'); await openDashboard(); }
catch (error) { showLogin(error.status === 401 ? '' : 'connectionError'); }
setInterval(() => { if (authenticated && !document.hidden) refresh(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && authenticated) refresh(); });
