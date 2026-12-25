// The one download the page offers. scripts/make-release.mjs makes this file
// and stops when the size here is not the real one.
const version = '0.5.0', file = `AgentOrchestrator-${version}-win-x64.zip`;
export const RELEASE = Object.freeze({
  version, file, megabytes: 149,
  url: `https://github.com/snowyukitty/agent-orchestrator/releases/download/v${version}/${file}`,
});
