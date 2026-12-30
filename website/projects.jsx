import React from 'react';
import { AuthorLinks, AuthorProfile } from './blog.jsx';

const gsoc = '/projects/gsoc/';
const jep14 = 'https://github.com/jenkinsci/jep/tree/master/jep/14';
const stackshare = 'https://stackshare.io/jenkins';

function Html({ html }) {
  return html && <div dangerouslySetInnerHTML={{ __html: html }} />;
}

function People({ people }) {
  return people.map((person, index) => (
    <React.Fragment key={index}>
      {index > 0 && ', '}{person.route ? <AuthorLinks authors={[person]} /> : person.name}
    </React.Fragment>
  ));
}

function Ideas({ page, hrefFor }) {
  const { year } = page.metadata;
  const groups = [
    ['Accepted ideas', (idea) => idea.status === 'published', false],
    ['Draft project ideas', (idea) => year === 2019 ? idea.status !== 'published' : idea.status === 'draft', false],
    ['Ongoing discussion', (idea) => year !== 2019 && idea.status === 'discussion', true],
  ];
  return <>
    <img src={page.logo} alt="Jenkins Google Summer of Code" width="128" />
    <p>This page lists project ideas for Google Summer of Code {year}. See the <a href={gsoc}>Jenkins GSoC page</a> for application information.</p>
    <p>To add an idea, see <a href={`${gsoc}proposing-project-ideas/`}>Proposing project ideas</a>.</p>
    {groups.map(([label, match, discussion]) => {
      const ideas = page.ideas.filter(match);
      return ideas.length > 0 && <section key={label}>
        <h2>{label}</h2>
        <table>
          <thead><tr><th scope="col">Project</th><th scope="col">Category</th>{!discussion && <th scope="col">Skills to study/improve</th>}</tr></thead>
          <tbody>{ideas.map((idea) => <tr key={idea.route}>
            <td>
              <a href={discussion && idea.discussion ? hrefFor(idea.discussion) : idea.route}><strong>{idea.title}</strong></a>
              {idea.goal && <><br />{idea.goal}</>}
              {!discussion && idea.mentors.length > 0 && <><br /><strong>Potential mentors: </strong><People people={idea.mentors} /></>}
            </td>
            <td>{idea.category ?? 'Undefined'}</td>
            {!discussion && <td>{idea.skills.join(', ')}</td>}
          </tr>)}</tbody>
        </table>
      </section>;
    })}
  </>;
}

function Adopters({ page }) {
  return <>
    <p>This page provides a list of Jenkins adopters.</p>
    <div className="grid-container">
      {page.companies.map((company) => <article key={company.name} className="card">
        <h2>{company.name}</h2>
        <a href={company.url}><img src={company.image} alt={company.name} height="128" loading="lazy" /></a>
        {company.detailsUrl && <p><a href={company.detailsUrl}>{company.detailsLinkText ?? 'Details'}</a></p>}
      </article>)}
    </div>
    <h2>More adopters</h2>
    <p><a href={stackshare}>Jenkins on StackShare</a> lists thousands of Jenkins adopters.</p>
    <a href={stackshare}><img src="/images/adopters/stackshare.png" alt="Adopters on StackShare" loading="lazy" /></a>
    <h2>References</h2>
    <ul>
      <li><a href={stackshare}>Jenkins on StackShare</a></li>
      <li><a href="https://stories.jenkins.io/">Jenkins stories – more case studies</a></li>
      <li><a href="/project/adopters/contributing/#add-your-org">Add your company to the listing</a></li>
    </ul>
  </>;
}

function Board({ page }) {
  const card = (person) => <React.Fragment key={`${person.name}-${person.start}-${person.role}`}>
    {person.role && <h3>{person.role}</h3>}
    <AuthorProfile author={person}>
      {person.start && <p><strong>Term:</strong> {person.start} – {person.end}</p>}
    </AuthorProfile>
  </React.Fragment>;
  return <>
    {page.past ? <>
      <h2>Founder</h2>
      <p>Kohsuke Kawaguchi created Jenkins and served on the Jenkins Governance Board from its inception until 2024.</p>
      {card(page.founder)}
    </> : <p>The Jenkins <a href="/project/governance/#governance-board">governance document</a> establishes a five-member board. Contact the board confidentially at <a href="mailto:jenkinsci-board@googlegroups.com">jenkinsci-board@googlegroups.com</a>.</p>}
    <h2>{page.past ? 'Past board members' : 'Current board members'}</h2>
    <div className="app-authors">{page.members.map(card)}</div>
    <h2>{page.past ? 'Past officers' : 'Officers'}</h2>
    {!page.past && <p>The Governance Board empowers officers under the <a href="/project/team-leads/">Team Leads</a> structure.</p>}
    <div className="app-authors">{page.officers.map(card)}</div>
    {!page.past && <>
      <h2>References</h2>
      <ul>
        <li><a href="/project/team-leads/">Officers</a></li>
        <li><a href="/project/board-election-process/">Board election process</a></li>
        <li><a href="/project/past-board/">Past board members and officers</a></li>
      </ul>
    </>}
  </>;
}

function Roadmap({ page, hrefFor }) {
  return <div id="project-roadmap">
    <p>Jenkins project offers a public community-driven roadmap.
      {' '}It aggregates key initiatives in all areas: features, infrastructure, documentation, community, etc.
      {' '}See <a href={jep14}>JEP-14</a> for more information about the public roadmap process.
      {' '}We do NOT commit on delivery dates, all initiatives depend on contributions.
      {' '}Anyone is welcome to participate and help us to deliver the initiatives below!
      {' '}<a href={hrefFor('/participate/')}>Contributing to Jenkins</a>
    </p>
    <p className="roadmap-filters" role="group" aria-label="Filters" hidden>Filters:
      {page.labels.map(({ name, displayName }) => <React.Fragment key={name}>{' '}
        <label><input type="checkbox" className="initiative-selector" id={`initiative-label-${name}`} /> {displayName}</label>
      </React.Fragment>)}
    </p>
    <table className="roadmap-table">
      <thead><tr>{page.statuses.map(({ id, displayName }) => <th scope="col" key={id}>{displayName}</th>)}</tr></thead>
      <tbody>{page.categories.map((category) => <React.Fragment key={category.name}>
        <tr className="status-category"><td className="cat-name" colSpan={page.statuses.length}><span>{category.name}</span></td></tr>
        <tr className="category-initiatives">{page.statuses.map(({ id, displayName, description }) => <td className={`status ${id}`} data-header={displayName} key={id}>
          {category.initiatives.filter(({ status }) => status === id).map((initiative) => {
            const link = initiative.link ?? category.link;
            return <div key={initiative.name} className={['status', 'initiative', id, ...(initiative.labels ?? []).map((label) => `initiative-label-${label}`)].join(' ')}>
              <a href={link ? hrefFor(link) : undefined} tabIndex={link ? undefined : 0} data-bs-toggle="tooltip"
                data-bs-placement="top" title={initiative.description ?? description}>{initiative.name}</a>
            </div>;
          })}
        </td>)}</tr>
      </React.Fragment>)}</tbody>
    </table>
    <h2 id="references">References</h2>
    <ul>
      <li><a href={jep14}>Roadmap process documentation (JEP-14)</a></li>
      <li><a href={`${jep14}#submitting-roadmap-suggestions`}>HOWTO: Suggest a new roadmap item</a></li>
      <li><a href="https://github.com/jenkins-infra/jenkins.io/blob/master/content/_data/roadmap/roadmap.yml">Open data (roadmap.yml)</a></li>
      <li><a href="https://github.com/jenkins-infra/jenkins.io/blob/master/content/_data/roadmap/archive.yml">Archive (completed and withdrawn roadmap items)</a></li>
    </ul>
  </div>;
}

function Suggest({ page }) {
  const fields = [
    ['Name', 'Your name', 'text', 'Mr. Jenkins'],
    ['Reply-To', 'Your email', 'email', 'jenkins@example.com'],
    ['Location', 'Location', 'text', 'Berlin, Germany'],
    ['Suggested Topic', 'Topic suggestion', 'text', 'Using Jenkins with This Cool Tech'],
  ];
  return <>
    <p>Jenkins Area Meetups around the world are interested in hearing your Jenkins story. Submit the form to let their organizers know you are interested.</p>
    <form action={page.action} method="post">
      {fields.map(([name, label, type, placeholder], index) => <p key={name}>
        <label htmlFor={`jam-field-${index}`}>{label}</label><br />
        <input id={`jam-field-${index}`} name={name} type={type} placeholder={placeholder} required />
      </p>)}
      <p><label htmlFor="jam-abstract">Abstract &amp; Bio</label><br /><textarea id="jam-abstract" name="Abstract" cols="40" rows="6" /></p>
      <button type="submit">Suggest topic</button>
    </form>
  </>;
}

function GsocDetail({ page }) {
  const { metadata, team, links } = page;
  const idea = metadata.layout === 'gsocprojectidea';
  const draft = links.find(({ label }) => label === 'draft')?.href;
  const skills = [metadata.skills].flat().filter(Boolean);
  return <>
    {metadata.goal && <p><strong>{idea ? 'Project goal:' : 'Goal:'}</strong> {metadata.goal}</p>}
    {metadata.status && <p><strong>Status:</strong> {metadata.status}</p>}
    {skills.length > 0 && <p><strong>Skills to study/improve:</strong> {skills.join(', ')}</p>}
    {idea && metadata.status === 'draft' && <p>This idea is still under discussion. You can apply, but the scope and implementation may change.</p>}
    {!idea && <><h2>Team</h2><ul>
      {team.contributor && <li>{metadata.layout === 'gsocproject' ? 'Student' : 'Contributor'}: <People people={[team.contributor]} /></li>}
      <li>Mentors: <People people={team.mentors} /></li>
      {team.advisors.length > 0 && <li>Advisors: <People people={team.advisors} /></li>}
    </ul></>}
    <h2>Details</h2>
    {metadata.showGoogleDoc && draft && <p>The details are available in the <a href={draft}>project draft</a>.</p>}
    <Html html={page.html} />
    {idea && <><h2>Potential mentors</h2><p><People people={team.mentors} /></p></>}
    <h2>Project links</h2>
    <ul>
      {links.map(({ label, href }) => <li key={label}><a href={href}>{{
        idea: 'Original project idea', draft: 'Project draft', emailThread: 'Discussion', github: 'GitHub', googlegroup: 'Mailing list',
      }[label] ?? label}</a></li>)}
      <li><a href={gsoc}>Jenkins GSoC page</a></li>
      {idea && <li><a href={`${gsoc}${metadata.year}/project-ideas/`}>Other {metadata.year} project ideas</a></li>}
    </ul>
  </>;
}

const components = {
  'project-ideas': Ideas,
  'project-adopters': Adopters,
  'project-board': Board,
  'project-jam-suggest': Suggest,
  'project-gsoc-detail': GsocDetail,
};

export function ProjectContent({ page, hrefFor = (href) => href }) {
  if (page.kind === 'project-roadmap') return <Roadmap page={page} hrefFor={hrefFor} />;
  const Component = components[page.kind];
  return <div className="doc-body">
    {Component ? <Component page={page} hrefFor={hrefFor} /> : <Html html={page.html} />}
  </div>;
}
