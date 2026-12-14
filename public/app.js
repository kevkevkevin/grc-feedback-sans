import { emojis, ratingLabels, getLanguage, setLanguage, api, makeId } from './shared.js';

const copy = {
  en: {
    title: 'Share your feedback · GRC & BCM', welcomeEyebrow: 'YOUR VOICE MAKES A DIFFERENCE', welcomeTitle: 'Your experience.', welcomeAccent: 'Our next chapter.',
    welcomeDescription: 'We’d love to hear about your GRC & BCM campaign experience. Help us make the next one even better.',
    welcomeSecondary: 'رأيك يهمنا، ويساهم في تطوير حملاتنا القادمة', shareFeedback: 'Share your feedback', oneMinute: 'Less than a minute', anonymous: 'Anonymous feedback',
    backToWelcome: 'Back to welcome', campaignFeedback: 'CAMPAIGN FEEDBACK', justBetweenUs: 'Your voice, in confidence',
    question1: 'How satisfied are you with your overall experience during the campaign?', question2: 'How would you rate the campaign’s activities and engagement?', question3: 'How can we improve future campaigns?',
    kicker1: 'THE OVERALL EXPERIENCE', kicker2: 'ACTIVITIES & ENGAGEMENT', kicker3: 'LOOKING AHEAD',
    description1: 'Think about your experience from start to finish. How did it feel?', description2: 'Tell us what you thought of the activities and opportunities to get involved.', description3: 'Have an idea for the next campaign? We’re listening.',
    lessSatisfied: 'Less satisfied', moreSatisfied: 'More satisfied', commentPlaceholder: 'Your ideas, suggestions, or anything you’d like us to know…', optionalComment: 'Optional · Every idea is welcome',
    back: 'Back', continue: 'Continue', submit: 'Send feedback', sending: 'Sending…', surveyFootnote: 'A few honest thoughts. A better experience for everyone.',
    feedbackReceived: 'FEEDBACK RECEIVED', thankYou: 'Thank you for', makingDifference: 'making a difference.', thanksDescription: 'Your feedback is in. Your perspective helps shape more meaningful campaigns ahead.',
    footerCampaign: 'GRC & BCM CAMPAIGN', footerMessage: 'Together, we keep getting better.', adminAccess: 'Admin access',
    chooseRating: 'Please choose an emoji to continue.', saveError: 'We couldn’t save your feedback. Check your connection and try again. Your answers are still here.',
    step: (number) => `QUESTION ${number} OF 3`, reset: (seconds) => `Ready for the next visitor in ${seconds}s`,
  },
  ar: {
    title: 'شاركنا رأيك · حملة GRC & BCM', welcomeEyebrow: 'رأيك يصنع الفرق', welcomeTitle: 'تجربتك اليوم.', welcomeAccent: 'تلهم حملاتنا القادمة.',
    welcomeDescription: 'يسعدنا أن نسمع رأيك حول تجربتك في حملة GRC & BCM. ساعدنا لنقدم تجربة أفضل في المرة القادمة.',
    welcomeSecondary: 'Your voice helps shape what comes next.', shareFeedback: 'شاركنا رأيك', oneMinute: 'أقل من دقيقة', anonymous: 'مشاركة دون اسم',
    backToWelcome: 'العودة إلى البداية', campaignFeedback: 'تقييم الحملة', justBetweenUs: 'رأيك بكل خصوصية',
    question1: 'ما مدى رضاك عن تجربتك العامة خلال الحملة؟', question2: 'كيف تقيّم أنشطة الحملة ومستوى التفاعل فيها؟', question3: 'كيف يمكننا تطوير حملاتنا القادمة؟',
    kicker1: 'التجربة العامة', kicker2: 'الأنشطة والتفاعل', kicker3: 'نحو حملات أفضل',
    description1: 'فكّر في تجربتك من البداية إلى النهاية. كيف كانت؟', description2: 'شاركنا انطباعك عن الأنشطة وفرص المشاركة والتفاعل.', description3: 'لديك فكرة للحملة القادمة؟ يسعدنا سماعها.',
    lessSatisfied: 'أقل رضا', moreSatisfied: 'أكثر رضا', commentPlaceholder: 'أفكارك، مقترحاتك، أو أي شيء تود مشاركته معنا…', optionalComment: 'اختياري · نرحب بكل فكرة',
    back: 'السابق', continue: 'التالي', submit: 'إرسال التقييم', sending: 'جارٍ الإرسال…', surveyFootnote: 'آراؤكم الصادقة تصنع تجربة أفضل للجميع.',
    feedbackReceived: 'تم استلام تقييمك', thankYou: 'شكرًا لك،', makingDifference: 'رأيك يصنع الفرق.', thanksDescription: 'وصلنا تقييمك. مساهمتك تساعدنا على تقديم حملات أكثر أثرًا في المستقبل.',
    footerCampaign: 'حملة GRC & BCM', footerMessage: 'معًا، نواصل التطور.', adminAccess: 'دخول الإدارة',
    chooseRating: 'يرجى اختيار رمز تعبيري للمتابعة.', saveError: 'تعذّر حفظ تقييمك. تحقق من الاتصال وحاول مرة أخرى. إجاباتك لا تزال محفوظة هنا.',
    step: (number) => `السؤال ${number} من ٣`, reset: (seconds) => `جاهز للمشارك التالي خلال ${seconds} ثانية`,
  },
};

let language = getLanguage();
let step = 1;
let answers = { id: makeId(), overallExperience: null, activitiesEngagement: null };
let sending = false;
let resetTimer;
let remaining = 20;
let errorKey = '';
const $ = id => document.getElementById(id);
const fields = { 1: 'overallExperience', 2: 'activitiesEngagement' };

function showView(id) {
  for (const section of document.querySelectorAll('.view')) section.hidden = section.id !== id;
  document.body.dataset.view = id;
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function showError(key = '') {
  errorKey = key;
  $('form-error').hidden = !key;
  $('form-error').textContent = key ? copy[language][key] : '';
}

function renderQuestion(focus = false) {
  const strings = copy[language];
  $('step-label').textContent = strings.step(step);
  $('progress').setAttribute('aria-valuenow', step);
  $('progress').setAttribute('aria-label', strings.step(step));
  [...$('progress').children].forEach((bar, index) => { bar.className = index < step ? 'is-complete' : ''; });
  $('question-kicker').textContent = strings[`kicker${step}`];
  $('question-title').textContent = strings[`question${step}`];
  $('question-description').textContent = strings[`description${step}`];
  $('rating-fieldset').hidden = step === 3;
  $('comment-field').hidden = step !== 3;
  $('rating-options').replaceChildren();
  if (step < 3) {
    $('rating-legend').textContent = strings[`question${step}`];
    ratingLabels[language].forEach((label, index) => {
      const container = document.createElement('label');
      container.className = 'rating-option';
      const input = document.createElement('input');
      input.type = 'radio'; input.name = fields[step]; input.value = index + 1;
      input.checked = answers[fields[step]] === index + 1;
      input.required = true;
      const visual = document.createElement('span');
      visual.className = 'rating-visual';
      const emoji = document.createElement('span');
      emoji.className = 'rating-emoji'; emoji.textContent = emojis[index]; emoji.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span'); text.className = 'rating-label'; text.textContent = label;
      const tick = document.createElement('span'); tick.className = 'rating-tick'; tick.textContent = '✓'; tick.setAttribute('aria-hidden', 'true');
      visual.append(emoji, text, tick); container.append(input, visual);
      input.addEventListener('change', () => { answers[fields[step]] = index + 1; showError(); });
      $('rating-options').append(container);
    });
  }
  $('next-label').textContent = sending ? strings.sending : step === 3 ? strings.submit : strings.continue;
  if (errorKey) showError(errorKey);
  if (focus) $('question-title').focus({ preventScroll: true });
}

function applyLanguage() {
  setLanguage(language, copy[language]);
  document.title = copy[language].title;
  $('welcome').querySelector('.welcome-arabic').lang = language === 'en' ? 'ar' : 'en';
  $('welcome').querySelector('.welcome-arabic').dir = language === 'en' ? 'rtl' : 'ltr';
  renderQuestion();
  if (!$('thank-you').hidden) $('reset-note').textContent = copy[language].reset(remaining);
}

function reset() {
  clearInterval(resetTimer);
  step = 1;
  answers = { id: makeId(), overallExperience: null, activitiesEngagement: null };
  $('improvement').value = '';
  $('character-count').textContent = '0 / 2,000';
  showError();
  showView('welcome');
  $('start-button').focus({ preventScroll: true });
}

document.querySelectorAll('[data-language]').forEach(button => button.addEventListener('click', () => {
  language = button.dataset.language; applyLanguage();
}));
$('start-button').addEventListener('click', () => { showView('questionnaire'); renderQuestion(true); });
$('home-button').addEventListener('click', () => { if (!sending) { showView('welcome'); $('start-button').focus(); } });
$('back-button').addEventListener('click', () => {
  if (sending) return;
  showError();
  if (step === 1) { showView('welcome'); $('start-button').focus(); }
  else { step--; renderQuestion(true); }
});
$('improvement').addEventListener('input', () => { $('character-count').textContent = `${$('improvement').value.length.toLocaleString('en-US')} / 2,000`; });
$('another-button').addEventListener('click', reset);
$('feedback-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (sending) return;
  if (step < 3) {
    if (!answers[fields[step]]) { showError('chooseRating'); $('rating-options').querySelector('input').focus(); return; }
    showError(); step++; renderQuestion(true); return;
  }
  sending = true; showError();
  for (const element of [$('next-button'), $('back-button'), $('home-button'), $('improvement'), ...document.querySelectorAll('[data-language]')]) element.disabled = true;
  renderQuestion();
  try {
    await api('/api/feedback', { method: 'POST', body: JSON.stringify({ ...answers, language, improvement: $('improvement').value.trim() }) });
    showView('thank-you');
    $('thanks-title').focus({ preventScroll: true });
    remaining = 20;
    $('reset-note').textContent = copy[language].reset(remaining);
    resetTimer = setInterval(() => {
      remaining--;
      if (remaining <= 0) reset();
      else $('reset-note').textContent = copy[language].reset(remaining);
    }, 1000);
  } catch { showError('saveError'); }
  finally {
    sending = false;
    for (const element of [$('next-button'), $('back-button'), $('home-button'), $('improvement'), ...document.querySelectorAll('[data-language]')]) element.disabled = false;
    renderQuestion();
  }
});

applyLanguage();
