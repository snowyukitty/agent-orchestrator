// ============================================================
// Interface words, each written in its own language
//
// Names of workflows, accounts and anything a person typed are never
// translated. Log lines and error messages stay in English so they can be
// searched and reported. So do the assurance wording (agents.js) and the
// untrusted-input warning (blocks.mjs): their exact text is a promise.
// ============================================================

import { SHEET_WORDS } from './words-sheets.mjs';

export const LANGS = Object.freeze(['en', 'ja', 'zh-Hant']);
export const LANG_NAMES = Object.freeze({ en: 'English', ja: '日本語', 'zh-Hant': '繁體中文' });

const NUMBER = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

export const WORDS = {
  en: {
    nav: { agents: 'Agents', terminals: 'Terminals', schedules: 'Schedules', runs: 'Runs', more: 'More' },
    next: time => `next ${time}`,
    save: 'Save', close: 'Close', nameLabel: 'Workflow name', newName: 'New Workflow', openLibrary: 'Workflows',
    whos: 'Who’s coming?', whosHow: 'Drag them onto the bus, or just tap.',
    nobody: 'Nobody here yet', nobodyHow: 'Add an account, or watch a trip with made-up ones first.', trySample: 'Try a made-up trip', addFirst: 'Add an account',
    looking: 'Looking for your accounts…',
    signs: {
      empty: 'Empty', ready: 'Ready', riding: 'On the road', all: 'Everyone’s back', done: 'All done', last: 'Last stop',
      failed: 'Broke down', stopped: 'Stopped', aboard: n => `${n} aboard`, fill: n => (n === 1 ? 'One seat to fill' : `${(NUMBER[n] || String(n)).replace(/^./, c => c.toUpperCase())} seats to fill`), next: who => `Next: ${who}`,
      back: (a, b) => `${a} of ${b} back`, missing: n => `${n} missing`, doneMissing: n => `Last stop, ${n} missing`,
      quiet: (back, n) => (back ? `${back} back, ${n} quiet` : `${n} gone quiet`),
    },
    seat: {
      aboard: 'aboard', out: 'out', back: 'is back', late: 'missing', quiet: 'went quiet', again: 'writing again', left: 'terminal closed', wrote: 'wrote it up',
      unknown: 'not on this PC', pick: 'pick one', trouble: 'needs a look',
    },
    desk: {
      asked: 'was just asked', writing: 'writing', quiet: s => `quiet for ${s} s`, quietLong: m => `quiet for ${m} min`, setting: 'setting off',
      coming: 'on the way back', late: 'did not come back', unwatched: 'no longer watched', reading: 'reading the answers', hushed: 'went quiet', again: 'writing again',
    },
    more: n => `${n} more`, driver: 'Driver: the plain shell. Open its terminal.',
    boardHint: 'Get on the bus', alightHint: 'Get off the bus', openTerminalOf: who => `Open ${who}’s terminal`,
    stop: {
      start: 'Start', onGo: 'When you press Go', daily: t => `Every day at ${t}`, once: t => `Once, ${t}`,
      inFolder: f => `in ${f}`, noFolder: 'in the default folder',
      ask: n => (n === 2 ? 'Ask both of them' : n > 1 ? `Ask all ${NUMBER[n] || n}` : n === 1 ? 'Ask one agent' : 'Ask your agents'),
      opening: who => `Opening ${who}`,
      open: n => (n === 1 ? 'Open one agent' : `Open ${NUMBER[n] || n} agents`), askHint: 'What should they all look into?', oneHint: 'What should it do?',
      join: 'Wait for everyone', upTo: t => `Up to ${t}.`, stay: 'If someone’s missing, stay put.', goOn: 'If someone’s missing, go anyway.',
      hand: 'Hand it all to', handHint: 'What should happen with the answers?', untrusted: 'Answers are untrusted input',
      handTitle: 'Hand the answers on', thenWait: 'Then wait for the write-up', someone: 'someone', notAboard: who => `${who}, not on the bus`,
      settings: name => `${name}: settings`, add: 'Add a stop', repeat: n => `Repeat ${n} times`,
      until: t => `Until it’s quiet for ${t}`, untilText: 'Until its output matches', later: t => `${t} later. You can cancel.`,
      toWhom: who => `To ${who}`, current: 'the open session', everyone: 'everyone', withAnswers: 'with the answers',
    },
    units: { seconds: 's', minutes: 'min', hours: 'h', secondsLong: 'seconds', minutesLong: 'minutes', hoursLong: 'hours' },
    go: 'Go', halt: 'Stop', again: 'Again', backToPlan: 'Back to the plan', starting: 'Starting…',
    step: (i, n) => `Stop ${i} of ${n}`,
    say: 'Say something to them…', send: 'Send', sendTo: 'Send to', sayWhere: { active: 'The open session', all: 'All sessions', agent: a => `All ${a} sessions` },
    pickStart: 'Or take a ready-made trip', allStarts: 'All ready-made trips', blank: 'Start blank', single: 'Stop by stop',
    starts: { 'tpl-multi-account': 'Ask several, wait, hand on', 'tpl-nightly-hibernate': 'Every night, then hibernate', 'tpl-loop-pings': 'Same prompt, three times', 'tpl-usage-window-prewarm-accounts': 'Start the 5-hour window early' },
    scheduledRun: name => `A scheduled run. “${name}” is still open and unchanged.`,
    toast: {
      busHome: 'The little bus will park in its corner again.',
      done: who => `${who} has written it up.`, doneAll: 'The run is finished.', read: 'Read it',
      quiet: who => `${who} has gone quiet. Have a look.`, quietAll: names => `The run is over. ${names} went quiet without a clear answer.`,
      again: who => `${who} is writing again. The run is no longer waiting for it.`,
      unread: names => `The run is over. It did not wait for ${names}.`,
      goneOn: names => `The run is over. ${names} didn’t come back.`,
      missing: (names, t) => `${names} didn’t come back within ${t}, so the run stopped there.`,
      missingGone: names => `${names} closed before answering, so the run stopped there.`,
      missingPart: names => `${names} came back without a complete answer, so the run stopped there.`,
      kept: 'Answers that did arrive are in Runs.',
      failed: name => `The run stopped at “${name}”.`, openLog: 'See what happened', openRuns: 'Open Runs',
      left: name => `${name} got off.`, undo: 'Undo',
      fill: n => (n === 1 ? 'Somebody still has to sit in the empty seat. Tap an animal, or drag it onto the bus.' : 'The empty seats still need somebody. Tap an animal, or drag it onto the bus.'),
      saved: name => `“${name}” is saved.`, notSaved: why => `That could not be saved: ${why}`, setToNow: 'Set to now.', nothingToRun: 'There is nothing to run yet.',
      alreadyOut: 'A trip is already under way. Stop it first.', nobodyListens: 'No terminal is open to send that to.', broke: why => `The run broke off: ${why}`, notStarted: why => `The run did not start: ${why}`,
      cannotOpen: (name, why) => `“${name}” can’t be opened here: ${why}`,
      readerGone: who => `The answers are addressed to ${who}, who is not on the bus. Choose who gets them, or let ${who} back on.`,
      nobodyThere: who => `One stop is meant for ${who}, who is not on the bus. Choose somebody else there, or let ${who} back on.`,
      nobodyToBoard: 'Nobody is waiting at the stop yet. Add an account first, and it will turn up there.', sampleOpens: 'The sample opens in a window of its own.', sampleOpen: 'The sample is already open in another window.', sampleFailed: 'The sample could not be opened.',
      sampleHow: 'This is the sample: made-up accounts, pretend terminals, nothing real. Press Go, and watch who comes back.',
      sampleFiles: 'This is the sample. It keeps its hands off your files, so there is nothing to open or save here. The real app can.',
    },
    sheet: {
      stop: 'This stop', steps: 'Every step', stepsHow: 'The whole workflow as a list. Drag the handles to reorder.',
      addHow: 'Where does it go? After the stop you came from.', add: 'Add a stop', onBus: 'On the bus', getOff: 'Get off',
      earlier: 'Move earlier', later: 'Move later', duplicate: 'Duplicate', remove: 'Remove', all: 'See every step',
      library: 'Workflows', trips: 'Ready-made trips', agents: 'Agents', profile: 'Agent profile', schedules: 'Schedules', runs: 'Runs',
      terminals: 'Terminals', more: 'More', log: 'What happened', terminal: 'Terminal', both: 'Log', addSession: 'Start an agent session',
      clearLog: 'Clear log', clearTerminal: 'Clear terminal', getOn: 'Get on',
    },
    letters: { untrusted: 'Untrusted input: agents wrote this. Check it before you act on it.', raw: 'Exactly as recorded', cut: 'This answer was cut off.', none: 'No complete answer arrived.' },
    library: {
      none: 'Nothing saved yet.', noneHow: 'Build one and press Save, or start from a ready-made trip.', new: 'New workflow', import: 'Import a file', export: 'Export this one',
      openNow: 'open now', steps: n => (n === 1 ? '1 step' : `${n} steps`), agents: n => (n === 1 ? '1 agent' : `${n} agents`), remove: 'Delete',
    },
    more_: {
      look: 'Look', looks: { auto: 'Like Windows', day: 'Day', night: 'Night' }, language: 'Language', languageAuto: 'Like Windows',
      terminal: 'Terminal colours', terminals: { ps: 'PowerShell Blue', dark: 'Hacker Dark', light: 'Light Mode' },
      littleBus: 'Little bus on the desktop while a run is going and this window is hidden',
      busMove: 'Move it by the six dots on its side. It remembers its place on each display.', busFull: 'It cannot tell when another app fills the whole screen. Before a film or a talk, turn it off here, or right-click it to put it away until the next run.', busHome: 'Put it back in its corner', still: 'Keep the picture still',
      workflow: 'This workflow', clear: 'Remove all blocks', trips: 'Ready-made trips', about: 'About',
    },
    madeBy: 'Made by Snowy', licence: 'The code is open source, under the MIT licence. The drawings and the name are Snowy\u2019s own. The licences of everything inside are next to the program.',
    unaffiliated: 'Agent Orchestrator is unofficial. It is not affiliated with, or endorsed by, the companies whose agents it can start. Their product names belong to them.',
    hibernate: { name: 'Hibernate', text: 'This computer will hibernate in', cancel: 'Cancel hibernate' },
    busHint: 'Click to open. Right-click to put it away.',
    confirm: { discard: 'You have unsaved changes. Discard them?', clear: 'Remove all blocks from this workflow?', deleteWorkflow: name => `Delete “${name}”? It is removed from this computer and cannot be brought back.` },
    blocks: {
      schedule: ['Schedule', 'Leave at a set time'], directory: ['Folder', 'Work in this folder'], agentStart: ['Open an agent', 'One account, one terminal'],
      agentSend: ['Ask', 'Send a prompt to one or to all'], agentWait: ['Wait for one', 'Until it is quiet or says a word'], agentJoin: ['Wait for everyone', 'Until every asked agent is ready'],
      command: ['Run a command', 'In a new terminal'], wait: ['Pause', 'Just wait a while'], input: ['Type', 'Into the open terminal'], keypress: ['Press a key', 'Enter, Escape, Ctrl + C'],
      loop: ['Repeat', 'What follows, several times'], loopEnd: ['End of repeat', 'Closes the nearest repeat'], log: ['Leave a note', 'A line in the log'], sleep: ['Hibernate', 'After a delay you can cancel'],
    },
    params: {
      datetime: 'Leaves at', mode: 'How often', path: 'Folder to work in', profileId: 'Account', 'agentSend.profileId': 'To', 'agentWait.profileId': 'Who',
      settleMs: 'Counts as ready after a silence of', text: 'Text to type', 'agentSend.text': 'Message', pressEnter: 'Press Enter after typing',
      expectResult: 'Each answer comes back to the next “Wait for everyone”', handoffFrom: 'Take along', idleMs: 'Ready after a silence of', pattern: 'Or when its output says',
      timeoutMs: 'Wait no longer than', onIncomplete: 'If someone is still missing', resultName: 'Name for the answers', command: 'Command', duration: 'Pause for', delay: 'Hibernate after',
      unit: 'Unit', key: 'Key', count: 'Times', message: 'Note',
    },
    options: {
      'mode.once': 'Once', 'mode.cron': 'Every day at this time', 'onIncomplete.stop': 'Stay here. Nothing goes on.', 'onIncomplete.continue': 'Go on, with a warning.',
      'unit.seconds': 'seconds', 'unit.minutes': 'minutes', 'unit.hours': 'hours',
      current: 'Whoever is open now', everyone: 'Everyone on the bus', pick: 'Pick an account', missing: id => `${id} (not on this PC)`, nothing: 'Nothing', gone: 'An answer that is no longer there', answers: (name, n) => `The answers called “${name}”, step ${n}`,
    },
    hints: { pattern: 'Optional', resultName: 'Optional, for example research', text: 'What should be typed?', path: 'Choose a folder', command: 'For example npm test', message: 'What should the log say?', now: 'Now', browse: 'Browse', idleUnused: 'Not used while answers are collected' },
  },

  ja: {
    nav: { agents: 'エージェント', terminals: '端末', schedules: 'スケジュール', runs: '実行記録', more: 'その他' },
    next: time => `次は ${time}`,
    save: '保存', close: '閉じる', nameLabel: 'ワークフロー名', newName: '新しいワークフロー', openLibrary: 'ワークフロー一覧',
    whos: 'だれを乗せる？', whosHow: 'バスまで引っぱるか、クリックしてください。',
    nobody: 'まだだれもいません', nobodyHow: 'アカウントを追加するか、まずは架空の乗客で試してみてください。', trySample: '架空の乗客で試す', addFirst: 'アカウントを追加',
    looking: 'アカウントを探しています…',
    signs: {
      empty: '空車', ready: '発車準備OK', riding: '運行中', all: '全員そろいました', done: '運行完了', last: '終点です',
      failed: '故障しました', stopped: '運転中止', aboard: n => `${n}人乗車`, fill: n => `空席 あと${n}`, next: who => `次は ${who}`,
      back: (a, b) => `あと${b - a}人`, missing: n => `${n}人 戻らず`, doneMissing: n => `終点（${n}人 戻らず）`,
      quiet: (back, n) => (back ? `${back}人戻り、${n}人は静か` : `${n}人 静かになりました`),
    },
    seat: {
      aboard: '乗車中', out: '外出中', back: '戻りました', late: '戻らず', quiet: '静かです', again: 'また執筆中', left: '端末は終了', wrote: 'まとめました',
      unknown: 'このPCになし', pick: '未選択', trouble: '要確認',
    },
    desk: {
      asked: '質問を送ったところ', writing: '書いています', quiet: s => `${s}秒 静か`, quietLong: m => `${m}分 静か`, setting: '出発しました',
      coming: '戻ってきます', late: '戻りませんでした', unwatched: 'もう見ていません', reading: '答えを読んでいます', hushed: '静かになりました', again: 'また書いています',
    },
    more: n => `ほか${n}人`, driver: '運転手は通常のシェルです。端末を開きます。',
    boardHint: 'バスに乗せる', alightHint: 'バスから降ろす', openTerminalOf: who => `${who} の端末を開く`,
    stop: {
      start: 'はじまり', onGo: '「発車」を押したとき', daily: t => `毎日 ${t}`, once: t => `1回だけ ${t}`,
      inFolder: f => `${f} フォルダー`, noFolder: '既定のフォルダー',
      ask: n => (n > 1 ? `${n}人に同じことを聞く` : 'エージェントに聞く'),
      opening: who => `${who} を開いています`,
      open: n => (n === 1 ? 'エージェントを開く' : `${n}人のエージェントを開く`), askHint: '全員に調べてほしいことは？', oneHint: 'してほしいことは？',
      join: '全員が戻るまで待つ', upTo: t => `最長${t}。`, stay: 'だれか戻らなければ、発車しません。', goOn: 'だれか戻らなくても、先へ進みます。',
      hand: '答えを渡す相手', handHint: '受け取った答えをどうしますか？', untrusted: '答えは信頼できない入力として扱います',
      handTitle: '答えを渡す', thenWait: 'そのあと、まとめ終わるまで待つ', someone: 'だれか', notAboard: who => `${who}（乗っていません）`,
      settings: name => `${name}の設定`, add: '停留所を追加', repeat: n => `${n}回くり返す`,
      until: t => `${t}静かになるまで`, untilText: '決めた文字が出るまで', later: t => `${t}後。取り消せます。`,
      toWhom: who => `${who} へ`, current: '開いている端末', everyone: '全員', withAnswers: '答えを添えて',
    },
    units: { seconds: '秒', minutes: '分', hours: '時間', secondsLong: '秒', minutesLong: '分', hoursLong: '時間' },
    go: '発車', halt: '停止', again: 'もう一度', backToPlan: '計画に戻る', starting: '準備中…',
    step: (i, n) => `${n}か所中 ${i}か所目`,
    say: 'みんなにひとこと…', send: '送る', sendTo: '送り先', sayWhere: { active: '開いている端末', all: 'すべての端末', agent: a => `${a} の端末すべて` },
    pickStart: 'できあがったコースから始める', allStarts: 'コースをすべて見る', blank: '白紙から', single: '停留所をひとつずつ',
    starts: { 'tpl-multi-account': 'みんなに聞いて、待って、渡す', 'tpl-nightly-hibernate': '毎晩動かして、休止状態へ', 'tpl-loop-pings': '同じ指示を3回', 'tpl-usage-window-prewarm-accounts': '5時間枠を早めに始める' },
    scheduledRun: name => `スケジュールによる実行です。「${name}」は開いたまま、変わっていません。`,
    toast: {
      busHome: '小さなバスは、もとの隅にとまります。',
      done: who => `${who} がまとめ終わりました。`, doneAll: '実行が終わりました。', read: '読む',
      quiet: who => `${who} が静かになりました。様子を見てください。`, quietAll: names => `実行は終わりました。${names} は、はっきりした答えのないまま静かになりました。`,
      again: who => `${who} がまた書き始めました。実行はもう待っていません。`,
      unread: names => `実行は終わりました。${names} の答えは待っていません。`,
      goneOn: names => `実行は終わりました。${names} は戻りませんでした。`,
      missing: (names, t) => `${names} が${t}以内に戻らなかったので、そこで止まりました。`,
      missingGone: names => `${names} が答える前に終了したので、そこで止まりました。`,
      missingPart: names => `${names} の答えが途中までだったので、そこで止まりました。`,
      kept: '届いた答えは実行記録にあります。',
      failed: name => `「${name}」で実行が止まりました。`, openLog: '何が起きたか見る', openRuns: '実行記録を開く',
      left: name => `${name} が降りました。`, undo: '元に戻す',
      fill: () => '空いている席にだれか乗せてください。動物をクリックするか、バスまで引っぱってください。',
      saved: name => `「${name}」を保存しました。`, notSaved: why => `保存できませんでした：${why}`, setToNow: '今の時刻にしました。', nothingToRun: 'まだ実行するものがありません。',
      alreadyOut: 'すでに運行中です。先に停止してください。', nobodyListens: '送り先の端末が開いていません。', broke: why => `実行が途中で止まりました：${why}`, notStarted: why => `実行を始められませんでした：${why}`,
      cannotOpen: (name, why) => `「${name}」はこのアプリでは開けません：${why}`,
      readerGone: who => `答えの宛先は ${who} ですが、バスに乗っていません。渡す相手を選び直すか、${who} をもう一度乗せてください。`,
      nobodyThere: who => `${who} あての停留所がありますが、${who} はバスに乗っていません。そこで別の相手を選ぶか、${who} をもう一度乗せてください。`,
      nobodyToBoard: '停留所にはまだだれもいません。先にアカウントを追加すると、ここで待つようになります。', sampleOpens: 'お試し版は、別のウィンドウで開きます。', sampleOpen: 'お試し版は、もう別のウィンドウで開いています。', sampleFailed: 'お試し版を開けませんでした。',
      sampleHow: 'これはお試し版です。アカウントは架空、端末は見せかけで、本物は何も動きません。「発車」を押して、だれが戻るか見ていてください。',
      sampleFiles: 'これはお試し版です。あなたのファイルにはさわらないので、ここでは開いたり保存したりできません。本物のアプリならできます。',
    },
    sheet: {
      stop: 'この停留所', steps: 'すべての手順', stepsHow: 'ワークフロー全体の一覧です。左のつまみで並べ替えられます。',
      addHow: '選ぶと、いまの停留所の次に入ります。', add: '停留所を追加', onBus: '乗っている人', getOff: '降ろす',
      earlier: '前へ', later: '後ろへ', duplicate: '複製', remove: '削除', all: 'すべての手順を見る',
      library: 'ワークフロー', trips: 'できあがったコース', agents: 'エージェント', profile: 'エージェントのプロファイル', schedules: 'スケジュール', runs: '実行記録',
      terminals: '端末', more: 'その他', log: '経過', terminal: '端末', both: 'ログ', addSession: 'エージェントの端末を開く',
      clearLog: 'ログを消去', clearTerminal: '端末を消去', getOn: '乗せる',
    },
    letters: { untrusted: '信頼できない入力：エージェントが書いた文章です。使う前に確かめてください。', raw: '記録されたままの内容', cut: 'この答えは途中で切れています。', none: '完全な答えは届きませんでした。' },
    library: {
      none: '保存したものはまだありません。', noneHow: '作って「保存」を押すか、できあがったコースから始めてください。', new: '新しいワークフロー', import: 'ファイルを読み込む', export: 'これを書き出す',
      openNow: '編集中', steps: n => `${n}手順`, agents: n => `エージェント${n}人`, remove: '削除',
    },
    more_: {
      look: '見た目', looks: { auto: 'Windowsに合わせる', day: '昼', night: '夜' }, language: '言語', languageAuto: 'Windowsに合わせる',
      terminal: '端末の配色', terminals: { ps: 'PowerShell Blue', dark: 'Hacker Dark', light: 'Light Mode' },
      littleBus: '実行中にこのウィンドウを隠したら、デスクトップに小さなバスを出す',
      busMove: '横にある6つの点をつかむと動かせます。場所はディスプレイごとに覚えます。', busFull: 'ほかのアプリが全画面になっているかどうかは、見分けられません。映画や発表の前には、ここでオフにするか、右クリックで次の実行までしまってください。', busHome: 'もとの隅に戻す', still: '絵を動かさない',
      workflow: 'このワークフロー', clear: 'ブロックをすべて外す', trips: 'できあがったコース', about: 'このアプリについて',
    },
    madeBy: 'Snowy がつくりました', licence: 'コードはオープンソースです（MIT ライセンス）。絵と名前は Snowy の作品です。含まれるもののライセンスは、プログラムと同じフォルダーにあります。',
    unaffiliated: 'Agent Orchestrator は非公式のアプリです。起動できるエージェントの提供元各社とは提携しておらず、推奨も受けていません。製品名は各社のものです。',
    hibernate: { name: '休止状態', text: '休止状態まで', cancel: '休止を取り消す' },
    busHint: 'クリックで開く。右クリックでしまう。',
    confirm: { discard: '保存していない変更があります。破棄しますか？', clear: 'このワークフローのブロックをすべて外しますか？', deleteWorkflow: name => `「${name}」を削除しますか？このPCから消え、元に戻せません。` },
    blocks: {
      schedule: ['スケジュール', '決めた時刻に発車'], directory: ['フォルダー', 'このフォルダーで作業'], agentStart: ['エージェントを開く', '1アカウントに1端末'],
      agentSend: ['聞く', '1人または全員に指示を送る'], agentWait: ['1人を待つ', '静かになるか、決めた文字が出るまで'], agentJoin: ['全員を待つ', '聞いた全員がそろうまで'],
      command: ['コマンドを実行', '新しい端末で'], wait: ['ひと休み', '少し待つだけ'], input: ['入力する', '開いている端末へ'], keypress: ['キーを押す', 'Enter、Escape、Ctrl + C'],
      loop: ['くり返す', 'ここから先を何回か'], loopEnd: ['くり返しの終わり', '直前のくり返しを閉じる'], log: ['メモを残す', 'ログに1行'], sleep: ['休止状態にする', '待ち時間のあいだは取り消せる'],
    },
    params: {
      datetime: '発車時刻', mode: '頻度', path: '作業フォルダー', profileId: 'アカウント', 'agentSend.profileId': '送り先', 'agentWait.profileId': 'だれを',
      settleMs: '準備完了とみなす静かな時間', text: '入力する文字', 'agentSend.text': '伝えること', pressEnter: '入力のあとEnterを押す',
      expectResult: '答えを次の「全員を待つ」に届ける', handoffFrom: '持っていくもの', idleMs: '完了とみなす静かな時間', pattern: 'または、この文字が出たとき',
      timeoutMs: '最長の待ち時間', onIncomplete: 'だれか戻らないとき', resultName: '答えの呼び名', command: 'コマンド', duration: '待つ時間', delay: '休止までの時間',
      unit: '単位', key: 'キー', count: '回数', message: 'メモ',
    },
    options: {
      'mode.once': '1回だけ', 'mode.cron': '毎日この時刻', 'onIncomplete.stop': 'ここで止まる。先へは進まない。', 'onIncomplete.continue': '警告を出して、先へ進む。',
      'unit.seconds': '秒', 'unit.minutes': '分', 'unit.hours': '時間',
      current: 'いま開いている端末', everyone: 'バスの全員', pick: 'アカウントを選ぶ', missing: id => `${id}（このPCになし）`, nothing: 'なし', gone: 'もう存在しない答え', answers: (name, n) => `「${name}」の答え（手順${n}）`,
    },
    hints: { pattern: '省略できます', resultName: '省略できます。例: research', text: '何を入力しますか？', path: 'フォルダーを選ぶ', command: '例: npm test', message: 'ログに書く内容', now: '今', browse: '参照', idleUnused: '答えを集めるあいだは使いません' },
  },

  'zh-Hant': {
    nav: { agents: 'Agent', terminals: '終端機', schedules: '排程', runs: '執行紀錄', more: '更多' },
    next: time => `下一班 ${time}`,
    save: '儲存', close: '關閉', nameLabel: '工作流程名稱', newName: '新的工作流程', openLibrary: '工作流程清單',
    whos: '今天誰要上車？', whosHow: '把他們拖上車，點一下也可以。',
    nobody: '這裡還沒有人', nobodyHow: '先新增帳號，或是用假帳號試一趟看看。', trySample: '用假帳號試一趟', addFirst: '新增帳號',
    looking: '正在找你的帳號…',
    signs: {
      empty: '空車', ready: '準備好了', riding: '行駛中', all: '全員到齊', done: '全部完成', last: '終點站',
      failed: '拋錨了', stopped: '已停駛', aboard: n => `${n} 位已上車`, fill: n => `還有 ${n} 個空位`, next: who => `下一站 ${who}`,
      back: (a, b) => `還差 ${b - a} 位`, missing: n => `${n} 位沒回來`, doneMissing: n => `終點站，${n} 位沒回來`,
      quiet: (back, n) => (back ? `${back} 位回來，${n} 位沒動靜` : `${n} 位沒動靜了`),
    },
    seat: {
      aboard: '在車上', out: '外出中', back: '回來了', late: '沒回來', quiet: '沒動靜了', again: '又在寫了', left: '終端機已結束', wrote: '寫好了',
      unknown: '這台電腦沒有', pick: '還沒選帳號', trouble: '需要看一下',
    },
    desk: {
      asked: '問題剛送出', writing: '正在寫', quiet: s => `安靜了 ${s} 秒`, quietLong: m => `安靜了 ${m} 分鐘`, setting: '出發了',
      coming: '正在回來', late: '沒有回來', unwatched: '沒有再盯著了', reading: '正在讀答案', hushed: '沒動靜了', again: '又在寫了',
    },
    more: n => `還有 ${n} 位`, driver: '司機是一般的 shell，打開它的終端機。',
    boardHint: '上車', alightHint: '下車', openTerminalOf: who => `打開 ${who} 的終端機`,
    stop: {
      start: '起點', onGo: '按下「發車」時', daily: t => `每天 ${t}`, once: t => `只有一次，${t}`,
      inFolder: f => `在 ${f} 資料夾`, noFolder: '在預設資料夾',
      ask: n => (n > 1 ? `同時問 ${n} 位` : '問 agent'),
      opening: who => `正在打開 ${who}`,
      open: n => (n === 1 ? '打開一位 agent' : `打開 ${n} 位 agent`), askHint: '想請大家查什麼？', oneHint: '想請它做什麼？',
      join: '等所有人回來', upTo: t => `最多等 ${t}。`, stay: '有人沒回來，就不開車。', goOn: '有人沒回來，也照樣出發。',
      hand: '全部交給', handHint: '收到答案之後要做什麼？', untrusted: '這些答案是不受信任的輸入',
      handTitle: '把答案交出去', thenWait: '接著等它寫完', someone: '某一位', notAboard: who => `${who}（不在車上）`,
      settings: name => `${name}：設定`, add: '加一站', repeat: n => `重複 ${n} 次`,
      until: t => `等到它安靜 ${t}`, untilText: '等到輸出出現指定文字', later: t => `${t}後，途中可以取消。`,
      toWhom: who => `給${who}`, current: '目前開著的終端機', everyone: '所有人', withAnswers: '附上答案',
    },
    units: { seconds: '秒', minutes: '分鐘', hours: '小時', secondsLong: '秒', minutesLong: '分鐘', hoursLong: '小時' },
    go: '發車', halt: '停止', again: '再一次', backToPlan: '回到規劃', starting: '準備中…',
    step: (i, n) => `第 ${i} 站，共 ${n} 站`,
    say: '跟大家說句話…', send: '送出', sendTo: '送給', sayWhere: { active: '目前開著的終端機', all: '所有終端機', agent: a => `所有 ${a} 終端機` },
    pickStart: '或者直接搭現成的路線', allStarts: '看全部路線', blank: '從空白開始', single: '一站一站加',
    starts: { 'tpl-multi-account': '問幾位、等到齊、再交棒', 'tpl-nightly-hibernate': '每晚跑完就休眠', 'tpl-loop-pings': '同一句話，重複三次', 'tpl-usage-window-prewarm-accounts': '提早啟動五小時額度' },
    scheduledRun: name => `這是排程啟動的。「${name}」還開著，沒有被動到。`,
    toast: {
      busHome: '小巴士會停回原來的角落。',
      done: who => `${who} 寫好了。`, doneAll: '這一趟跑完了。', read: '看結果',
      quiet: who => `${who} 沒動靜了，去看一下吧。`, quietAll: names => `這一趟結束了。${names} 沒動靜了，但沒有明確交出答案。`,
      again: who => `${who} 又開始寫了，不過這一趟已經沒有在等它。`,
      unread: names => `這一趟結束了，沒有等 ${names} 的答案。`,
      goneOn: names => `這一趟結束了，${names} 沒有回來。`,
      missing: (names, t) => `${names} 在 ${t}內沒有回來，所以就停在這裡。`,
      missingGone: names => `${names} 還沒回答就結束了，所以就停在這裡。`,
      missingPart: names => `${names} 帶回來的答案不完整，所以就停在這裡。`,
      kept: '已經送回來的答案在執行紀錄裡。',
      failed: name => `這一趟停在「${name}」。`, openLog: '看看發生什麼事', openRuns: '打開執行紀錄',
      left: name => `${name} 下車了。`, undo: '復原',
      fill: () => '還有空位等人坐。點一下動物，或把牠拖上車。',
      saved: name => `「${name}」已儲存。`, notSaved: why => `沒有存成功：${why}`, setToNow: '已設為現在。', nothingToRun: '還沒有東西可以跑。',
      alreadyOut: '已經有一趟在路上了，請先停止。', nobodyListens: '沒有開著的終端機可以收。', broke: why => `這一趟中途停了：${why}`, notStarted: why => `沒有發車成功：${why}`,
      cannotOpen: (name, why) => `「${name}」在這裡打不開：${why}`,
      readerGone: who => `答案寫明要交給 ${who}，可是它不在車上。請重新選一位，或是讓 ${who} 再上車。`,
      nobodyThere: who => `有一站是給 ${who} 的，可是它不在車上。請在那一站換一位，或是讓 ${who} 再上車。`,
      nobodyToBoard: '站牌旁還沒有人。先新增帳號，它就會來這裡等車。', sampleOpens: '試玩版會在另一個視窗打開。', sampleOpen: '試玩版已經在另一個視窗開著了。', sampleFailed: '試玩版打不開。',
      sampleHow: '這是試玩版：帳號是假的，終端機也是假的，不會動到任何真的東西。按「發車」，看看誰先回來。',
      sampleFiles: '這是試玩版，不會碰你的檔案，所以在這裡不能打開或另存。正式的 app 可以。',
    },
    sheet: {
      stop: '這一站', steps: '所有步驟', stepsHow: '整個工作流程的清單，拖曳左邊的把手可以調整順序。',
      addHow: '選好之後，會加在目前這一站的後面。', add: '加一站', onBus: '車上的人', getOff: '下車',
      earlier: '往前移', later: '往後移', duplicate: '複製一份', remove: '移除', all: '看所有步驟',
      library: '工作流程', trips: '現成的路線', agents: 'Agent', profile: 'Agent 設定檔', schedules: '排程', runs: '執行紀錄',
      terminals: '終端機', more: '更多', log: '過程', terminal: '終端機', both: '紀錄', addSession: '打開一個 agent 終端機',
      clearLog: '清除紀錄', clearTerminal: '清除終端機', getOn: '上車',
    },
    letters: { untrusted: '不受信任的輸入：這是 agent 寫的，照做之前請先查證。', raw: '原始紀錄', cut: '這份答案被截斷了。', none: '沒有收到完整的答案。' },
    library: {
      none: '還沒有儲存任何工作流程。', noneHow: '做好一個後按「儲存」，或從現成的路線開始。', new: '新的工作流程', import: '匯入檔案', export: '匯出這一個',
      openNow: '編輯中', steps: n => `${n} 個步驟`, agents: n => `${n} 位 agent`, remove: '刪除',
    },
    more_: {
      look: '外觀', looks: { auto: '跟著 Windows', day: '白天', night: '夜晚' }, language: '語言', languageAuto: '跟著 Windows',
      terminal: '終端機配色', terminals: { ps: 'PowerShell Blue', dark: 'Hacker Dark', light: 'Light Mode' },
      littleBus: '執行中而這個視窗被收起來時，在桌面放一台小巴士',
      busMove: '抓住車身上的六個點就能移動。每個螢幕的位置都會記住。', busFull: '它無法判斷其他 app 是不是正在全螢幕。看影片或簡報之前，請在這裡關掉，或按右鍵收起來，下次執行才會再出現。', busHome: '放回原來的角落', still: '畫面保持不動',
      workflow: '這個工作流程', clear: '移除所有步驟', trips: '現成的路線', about: '關於',
    },
    madeBy: '由 Snowy 製作', licence: '程式碼開放，採用 MIT 授權。圖畫和名字是 Snowy 的作品。裡面用到的東西，授權都放在程式旁邊。',
    unaffiliated: 'Agent Orchestrator 是非官方的應用程式，與它能啟動的 agent 背後的公司沒有合作關係，也未經其認可。產品名稱屬於各該公司。',
    hibernate: { name: '休眠', text: '這台電腦將進入休眠，倒數', cancel: '取消休眠' },
    busHint: '點一下打開，按右鍵收起來。',
    confirm: { discard: '有變更還沒儲存，要捨棄嗎？', clear: '要移除這個工作流程的所有步驟嗎？', deleteWorkflow: name => `要刪除「${name}」嗎？它會從這台電腦移除，無法復原。` },
    blocks: {
      schedule: ['排程', '在指定的時間出發'], directory: ['資料夾', '在這個資料夾裡工作'], agentStart: ['打開一位 agent', '一個帳號，一個終端機'],
      agentSend: ['提問', '把同一段話送給一位或所有人'], agentWait: ['等一位', '直到它安靜下來，或說出某個字'], agentJoin: ['等所有人', '直到被問的人都到齊'],
      command: ['執行指令', '在新的終端機裡'], wait: ['停一下', '單純等一段時間'], input: ['打字', '打進目前開著的終端機'], keypress: ['按一個鍵', 'Enter、Escape、Ctrl + C'],
      loop: ['重複', '把後面的站跑好幾次'], loopEnd: ['重複到這裡', '結束最近的一個重複'], log: ['留一句話', '寫一行到紀錄'], sleep: ['休眠', '倒數時可以取消'],
    },
    params: {
      datetime: '出發時間', mode: '多久一次', path: '工作資料夾', profileId: '帳號', 'agentSend.profileId': '送給', 'agentWait.profileId': '等誰',
      settleMs: '安靜多久算準備好', text: '要打的字', 'agentSend.text': '要說的話', pressEnter: '打完後按 Enter',
      expectResult: '把每個人的答案帶回下一個「等所有人」', handoffFrom: '一起帶上', idleMs: '安靜多久算完成', pattern: '或輸出出現這段文字時',
      timeoutMs: '最多等多久', onIncomplete: '如果有人沒回來', resultName: '這批答案的名稱', command: '指令', duration: '停多久', delay: '多久後休眠',
      unit: '單位', key: '按鍵', count: '次數', message: '內容',
    },
    options: {
      'mode.once': '只有一次', 'mode.cron': '每天這個時間', 'onIncomplete.stop': '停在這裡，後面都不執行。', 'onIncomplete.continue': '提出警告，然後繼續。',
      'unit.seconds': '秒', 'unit.minutes': '分鐘', 'unit.hours': '小時',
      current: '目前開著的那一位', everyone: '車上所有人', pick: '選一個帳號', missing: id => `${id}（這台電腦沒有）`, nothing: '什麼都不帶', gone: '已經不存在的答案', answers: (name, n) => `名為「${name}」的答案（步驟 ${n}）`,
    },
    hints: { pattern: '可以留空', resultName: '可以留空，例如 research', text: '要打什麼字？', path: '選一個資料夾', command: '例如 npm test', message: '紀錄裡要寫什麼？', now: '現在', browse: '瀏覽', idleUnused: '收集答案時不會用到' },
  },
};

for (const lang of LANGS) Object.assign(WORDS[lang], SHEET_WORDS[lang]);

let current = 'en';
/** The language in use. '' or an unknown value follows the system's. */
export function setLanguage(lang, system = '') {
  if (LANGS.includes(lang)) current = lang;
  else if (/^ja\b/i.test(system)) current = 'ja';
  else current = /^zh-(?:Hant|TW|HK|MO)\b/i.test(system) ? 'zh-Hant' : 'en';
  return current;
}
export const language = () => current;
export const words = () => WORDS[current];

export function wordsFor(lang) {
  return WORDS[LANGS.includes(lang) ? lang : 'en'];
}

/** What the rollsign says for a run. The only place these states are worded. */
export function signText(lang, { phase, ready = 0, late = 0, total = 0, quiet = 0, open = 0 } = {}) {
  const { signs } = wordsFor(lang);
  if (phase === 'waiting') {
    if (late > 0) return signs.missing(late);
    if (quiet > 0) return signs.quiet(ready, quiet);
    return total > 0 && ready >= total ? signs.all : signs.back(ready, total);
  }
  if (phase === 'missing') return signs.missing(Math.max(1, late || total - ready));
  if (phase === 'done' && late > 0) return signs.doneMissing(late);
  // The run is over, but somebody was never heard to answer. Not “all done”.
  if (phase === 'done' && quiet > 0) return signs.quiet(0, quiet);
  if (phase === 'done' && open > 0) return signs.last;
  return typeof signs[phase] === 'string' ? signs[phase] : '';
}

/** A length of time in words: 90 → "1.5 min". */
export function duration(ms, lang = current) {
  const { units } = wordsFor(lang), value = Number(ms) || 0;
  const gap = lang === 'en' || lang === 'zh-Hant' ? ' ' : '';
  const [n, unit] = value >= 3600000 ? [value / 3600000, units.hours] : value >= 60000 ? [value / 60000, units.minutes] : [value / 1000, units.seconds];
  return `${+n.toFixed(1)}${gap}${unit}`;
}
