const jira = 'https://issues.jenkins.io/secure/CreateIssueDetails!init.jspa';

export function issueLinks(hash = '') {
  const [component, plugin] = hash.replace(/^#/, '').split('/');
  const fields = /^\d+$/.test(component) ? `&components=${component}` : '';
  const pluginId = /^[a-zA-Z0-9_-]+$/.test(plugin ?? '') ? plugin : 'INSERT_PLUGIN_ID_HERE';
  return {
    bug: `${jira}?pid=10172&issuetype=1&priority=4${fields}`,
    rfe: `${jira}?pid=10172&issuetype=2&priority=4${fields}`,
    security: `${jira}?pid=10180&issuetype=10103&components=17329&summary=${encodeURIComponent(`[${pluginId}] Insert Summary Here`)}`,
  };
}

if (typeof document !== 'undefined') {
  const update = () => {
    for (const [kind, href] of Object.entries(issueLinks(window.location.hash))) {
      document.getElementById(`link-${kind}`).href = href;
    }
  };
  update();
  window.addEventListener('hashchange', update);
}
