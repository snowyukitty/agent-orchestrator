// ============================================================
// Open the sample from the real window
//
// Somebody without an account, or without any agent on this computer, can look
// at the whole app first. The sample is a second copy of the app on its own
// throwaway folder (see sample-data.js), so nothing here is touched by it.
// ============================================================
const LANGUAGES = new Set(['en', 'ja', 'zh-Hant']);
const LANGUAGE_FLAG = '--sample-language=';

function sampleLanguage(argv) {
  const asked = argv.find(arg => arg.startsWith(LANGUAGE_FLAG))?.slice(LANGUAGE_FLAG.length);
  return LANGUAGES.has(asked) ? asked : '';
}

/** One sample at a time: a second press reports the one that is open. */
function createSampleLauncher({ spawn, execPath, appPath, isPackaged, env }) {
  let child = null;
  return ({ language } = {}) => {
    if (child) return 'already-open';
    const childEnv = { ...env };
    delete childEnv.ELECTRON_RUN_AS_NODE;
    const mine = spawn(execPath, [
      ...(isPackaged ? [] : [appPath]),
      '--sample-data', '--sample-trip',
      ...(LANGUAGES.has(language) ? [`${LANGUAGE_FLAG}${language}`] : []),
    ], { detached: true, stdio: 'ignore', env: childEnv });
    child = mine;
    const gone = () => { if (child === mine) child = null; };
    mine.on('exit', gone);
    mine.on('error', gone);
    mine.unref();
    return 'opened';
  };
}

module.exports = { createSampleLauncher, sampleLanguage };
