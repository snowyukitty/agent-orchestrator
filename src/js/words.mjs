// ============================================================
// Interface words, each written in its own language
//
// Names of workflows, accounts and anything a person typed are never
// translated. Log lines and error messages stay in English so they can be
// searched and reported.
// ============================================================

export const LANGS = Object.freeze(['en', 'ja', 'zh-Hant']);

export const WORDS = {
  en: {
    signs: {
      riding: 'On the road', all: 'Everyone’s back', done: 'All done', failed: 'Broke down', stopped: 'Stopped',
      back: (a, b) => `${a} of ${b} back`, missing: n => `${n} missing`,
    },
    busHint: 'Click to open. Right-click to put it away.',
  },
  ja: {
    signs: {
      riding: '運行中', all: '全員そろいました', done: '終点です', failed: '故障しました', stopped: '運転中止',
      back: (a, b) => `あと${b - a}人`, missing: n => `${n}人 戻らず`,
    },
    busHint: 'クリックで開く。右クリックでしまう。',
  },
  'zh-Hant': {
    signs: {
      riding: '行駛中', all: '全員到齊', done: '到站了', failed: '拋錨了', stopped: '已停駛',
      back: (a, b) => `還差 ${b - a} 位`, missing: n => `${n} 位沒回來`,
    },
    busHint: '點一下打開，按右鍵收起來。',
  },
};

export function wordsFor(lang) {
  return WORDS[LANGS.includes(lang) ? lang : 'en'];
}

/** What the rollsign says for a run. The only place these states are worded. */
export function signText(lang, { phase, ready = 0, total = 0 } = {}) {
  const { signs } = wordsFor(lang);
  if (phase === 'waiting') return total > 0 && ready >= total ? signs.all : signs.back(ready, total);
  if (phase === 'missing') return signs.missing(Math.max(1, total - ready));
  return signs[phase] || '';
}
