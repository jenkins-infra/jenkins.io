const ratingService = 'https://rating.jenkins.io/rate/';
const choices = [
  [1, 'sunny-outline', 'I had no major issues with this release'],
  [0, 'cloud-outline', 'I experienced notable issues'],
  [-1, 'thunderstorm-outline', 'I had to roll back'],
];

function serviceScript(url, doc) {
  return new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    script.src = url;
    script.onload = () => { script.remove(); resolve(); };
    script.onerror = () => { script.remove(); reject(new Error('The Jenkins rating service did not respond.')); };
    doc.head.append(script);
  });
}

export function issueLink(id) {
  if (/^\d+$/.test(id)) return [`https://issue-redirect.jenkins.io/issue/${id}`, `JENKINS-${id}`];
  const url = URL.parse(id);
  if (url?.protocol !== 'https:') return null;
  return [url.href, url.href.replace('https://github.com/jenkinsci/', '').replace('/issues/', '#')];
}

export async function voteForRelease(version, rating, browser, request) {
  let issue = '';
  if (rating <= 0) {
    issue = browser.prompt('GitHub issue URL for the problem you encountered:', '');
    if (issue === '') {
      issue = browser.prompt('An issue reference helps us improve Jenkins. Enter an issue number or leave this blank to skip:', '');
    }
    if (issue === null) return false;
  }
  const query = new URLSearchParams({ version, rating, issue });
  await request(`${ratingService}submit.php?${query}`);
  return true;
}

async function showRatings(doc, browser, cards, request) {
  const status = doc.querySelector('[data-ratings-status]');
  try {
    // The service returns a classic script assigning window.data, not a CORS-readable JSON response.
    await request(`${ratingService}result.php`);
    if (!browser.data || typeof browser.data !== 'object') throw new Error('Invalid rating data');
  } catch {
    status.textContent = 'Release ratings are currently unavailable.';
    return;
  }
  for (const card of cards) {
    const version = card.dataset.releaseRating;
    const data = browser.data[version];
    const counts = Array.isArray(data) ? data : [];
    const controls = doc.createElement('div');
    controls.className = 'app-status-container__icons';
    const buttons = choices.map(([rating, iconName, description], index) => {
      const button = doc.createElement('button');
      const count = String(counts[index] ?? 0);
      button.type = 'button';
      button.className = 'app-button app-button--tertiary';
      button.dataset.tooltip = description;
      button.setAttribute('aria-label', `${description} (${count})`);
      const icon = doc.createElement('ion-icon');
      icon.setAttribute('name', iconName);
      icon.setAttribute('aria-hidden', 'true');
      button.append(count, icon);
      button.addEventListener('click', async () => {
        for (const control of buttons) control.disabled = true;
        try {
          if (await voteForRelease(version, rating, browser, request)) {
            browser.alert('Thanks!');
            browser.location.reload();
          }
        } catch {
          status.textContent = 'Could not submit your rating. Please try again.';
        } finally {
          for (const control of buttons) control.disabled = false;
        }
      });
      return button;
    });
    controls.append(...buttons);
    card.append(controls);
    const issues = [];
    for (let index = 3; index + 1 < counts.length; index += 2) {
      const link = issueLink(counts[index]);
      if (link) issues.push({ link, count: counts[index + 1] });
    }
    if (issues.length) {
      const related = doc.createElement('span');
      related.className = 'app-status-container__issues';
      related.append('Community reported issues:');
      for (const { link: [href, label], count } of issues.sort((left, right) => right.count - left.count)) {
        const anchor = doc.createElement('a');
        anchor.href = href;
        anchor.textContent = label;
        related.append(` ${count}\u00d7 `, anchor);
      }
      card.append(related);
    }
    card.hidden = false;
  }
}

export async function initReleaseActions(doc, browser, request = (url) => serviceScript(url, doc)) {
  const installer = doc.querySelector('[data-start-download]');
  if (installer) browser.location.assign(installer.href);
  for (const button of doc.querySelectorAll('[data-copy-checksum]')) {
    if (!browser.navigator.clipboard) continue;
    const checksum = doc.getElementById(button.dataset.copyChecksum);
    const status = button.parentElement.querySelector('[data-copy-status]');
    button.hidden = false;
    button.addEventListener('click', async () => {
      try {
        await browser.navigator.clipboard.writeText(checksum.textContent);
        status.textContent = 'Checksum copied.';
      } catch {
        status.textContent = 'Could not copy. Select and copy the checksum manually.';
      }
    });
  }
  const cards = doc.querySelectorAll('[data-release-rating]');
  if (cards.length) await showRatings(doc, browser, cards, request);
}

if (typeof document !== 'undefined') void initReleaseActions(document, window);
