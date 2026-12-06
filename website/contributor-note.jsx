import React from 'react';

const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function ContributorNote({ contributors = [] }) {
  if (!contributors?.length) return null;
  return <aside className="thank-you-block" aria-label="Thank you to our contributors">
    <div className="thank-you-box">
      {contributors.map((contributor) => {
        const { GH_HANDLE: handle, GH_HANDLE_URL: profile, GH_HANDLE_AVATAR: avatar,
          MONTH: month, NBR_PR: count, REPOSITORIES: repos } = contributor;
        const repositories = repos.trim().split(/\s+/);
        return <div className="contributor-data" key={`${month}-${handle}`}>
          <div className="image-div"><img src={avatar} alt="" width="50" height="50" loading="lazy" /></div>
          <div className="desc-div">
            <p>Thank you <a href={profile}>{handle}</a></p>
            <p>for making {count} pull request{Number(count) === 1 ? '' : 's'}</p>
            <p>to the {repositories.map((repo, index) => <React.Fragment key={repo}>
              {index > 0 && ', '}<a href={`https://github.com/${repo}`}>{repo.split('/').at(-1)}</a>
            </React.Fragment>)}</p>
            <p>repo{repositories.length === 1 ? '' : 's'} in <time dateTime={month}>{monthLabel.format(new Date(`${month}-01T00:00:00Z`))}</time>!</p>
          </div>
        </div>;
      })}
    </div>
  </aside>;
}
