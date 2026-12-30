import React from 'react';
import { Avatar, BlogCards } from './blog.jsx';
import { Feedback } from './feedback.jsx';
import { HeadingPermalink } from './heading-permalink.jsx';

const calendarId = '4ss12f0mqr3tbp1t2fe369slf4@group.calendar.google.com';
const calendarUrl = `https://calendar.google.com/calendar/embed?${new URLSearchParams({
  showCalendars: '0', height: '600', wkst: '1', bgcolor: '#FFFFFF', mode: 'WEEK', src: calendarId, color: '#29527A',
})}`;
const timezones = [['', '(auto)'], ['GMT', 'GMT'], ['CET', 'CET'], ['America/New_York', 'US Eastern'],
  ['America/Los_Angeles', 'US Pacific'], ['Asia/Tokyo', 'Tokyo'], ['Asia/Shanghai', 'Shanghai']];
const eventLinks = [
  ['/events/online-meetup/', 'Jenkins Online Meetup.', 'Our project has a virtual meetup for users and developers. We organize regular events and webinars there.'],
  ['/projects/jam/', 'Local meetups.', 'Jenkins contributors organize many local CI/CD and Jenkins meetups around the world. There might be one in your city!'],
  ['/events/contributor-summit/', 'Contributor Summits.', 'We organize a few contributor summits every year. It brings together current community members and future contributors to learn, meet, and help shape the future of Jenkins.'],
  ['/events/devops-world/', 'DevOps World.', 'CloudBees organizes the DevOps World conference and includes Jenkins topics in the conference agenda.'],
  ['/events/hacktoberfest/', 'Hacktoberfest.', 'Jenkins project is participating to Hacktoberfest.'],
];
const eventDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', weekday: 'short' });
const eventTime = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit', hour12: true });

function EventHeading({ as: Heading = 'h2', id, children }) {
  return <Heading id={id} className="h1">{children}{' '}
    <HeadingPermalink className="event-permalink" id={id} label={children} />
  </Heading>;
}

function EventCard({ event, descriptionId }) {
  // Show the event's authored local time, not the build machine's time zone.
  const date = new Date(`${event.date.slice(0, 10)}T${event.date.slice(11, 19) || '00:00:00'}Z`);
  const parts = Object.fromEntries(eventDate.formatToParts(date).map(({ type, value }) => [type, value]));
  return <li className="post event col-md-3 text-center">
    <a className="body" href={event.link}>
      <time className="date-time" dateTime={event.date}>
        <span className="date"><span className="month">{parts.month}</span>{' '}
          <span className="day">{parts.day}</span><span className="dow">{parts.weekday}</span>
        </span>
        <span className="time d-block">{eventTime.format(date).toLowerCase()}</span>
      </time>
      <h3 className="h5">{event.title}</h3>
      {event.location}
    </a>
    {event.body && <>
      <p className="teaser" id={descriptionId}>{event.body}</p>
      <button type="button" className="btn btn-link btn-sm" data-event-teaser aria-controls={descriptionId} hidden>Show more</button>
    </>}
  </li>;
}

function Events({ events, hrefFor }) {
  const upcoming = events.filter(({ start }) => start > Date.now());
  return <div className="app-events">
    <EventHeading as="h1" id="jenkins-events">Jenkins Events</EventHeading>
    <p>There are many online and local Jenkins-related events: including conferences, meetups, webinars, hackathons, etc.</p>
    <ul>{eventLinks.map(([href, label, description]) => <li key={href}><a href={hrefFor(href)}>{label}</a>{' '}{description}</li>)}</ul>
    <EventHeading id="major-events">Major Events</EventHeading>
    {upcoming.length ? <ul className="row ji-item-list app-event-list">{upcoming.map((event, index) =>
      <EventCard key={`${event.start}-${event.title}`} event={event} descriptionId={`event-description-${index}`} />)}</ul> : <>
      <p>There are no upcoming major events registered in the database. If you see that your event is missing, please submit a change to our website.</p>
      <p><a href="https://github.com/jenkins-infra/jenkins.io/blob/master/CONTRIBUTING.adoc#adding-an-event">&gt; How to add an event to the Jenkins website?</a></p>
    </>}
    <EventHeading id="event-calendar">Event calendar</EventHeading>
    <p>We have a calendar which lists events related to Jenkins, including regular SIG and project meetings.
      {' '}This calendar is also available in the (<a href={`https://calendar.google.com/calendar/ical/${encodeURIComponent(calendarId)}/public/basic.ics`}>.ics format</a>).
    </p>
    <div id="calendar-container">
      <iframe title="Jenkins event calendar" src={calendarUrl} loading="lazy" width="1024" height="600" />
    </div>
    <p hidden id="calendar-timezone-controls"><label htmlFor="selected_timezone">View calendar using time zone:</label>{' '}
      <select id="selected_timezone">{timezones.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
    </p>
  </div>;
}

function SigLinks({ links = {} }) {
  const destinations = [
    ['Mailing list', links.googlegroup && `https://groups.google.com/g/${links.googlegroup}`],
    ['Gitter', links.gitter && `https://app.gitter.im/#/room/#${links.gitter}`],
    ['Meetings', links.meetings],
  ].filter(([, href]) => href);
  return destinations.length > 0 && <ul>{destinations.map(([label, href]) => <li key={label}><a href={href}>{label}</a></li>)}</ul>;
}

function MemberList({ members, hrefFor }) {
  return <ul>{members.map((member) => <li key={member.id}>
    <a className="app-author-link" href={hrefFor(member.route)} data-user-name={member.name}>
      <Avatar author={member} /><span>{member.name}</span>
    </a>
  </li>)}</ul>;
}

function SigRoster({ roster, organizations, hrefFor }) {
  const { leads, participants } = roster;
  return <div className="row">
    <div className="col-lg-4">
      {leads.length > 0 && <>
        <h3 className="h6 lh-base fw-normal mb-0">{leads.length === 1 ? 'Lead:' : 'Leads:'}</h3>
        <MemberList members={leads} hrefFor={hrefFor} />
      </>}
      {organizations?.length > 0 && <>
        <h3 className="h6 lh-base fw-normal mb-0">Organizations:</h3>
        <ul>{organizations.map(({ name, github }) => <li key={github}><a href={`https://github.com/${github}`}>{name}</a></li>)}</ul>
      </>}
    </div>
    {participants[0].length > 0 && <div className="col-lg-8">
      <h3 className="h6 lh-base fw-normal mb-0">Participants:</h3>
      <div className="row">{participants.map((members, index) => <div className="col-lg-6" key={index}>
        <MemberList members={members} hrefFor={hrefFor} />
      </div>)}</div>
    </div>}
  </div>;
}

function Body({ html }) {
  return <div className="doc-body" dangerouslySetInnerHTML={{ __html: html }} />;
}

function SolutionBanner({ page, hrefFor }) {
  const { jumbotron, intro } = page.data;
  return <div className="jumbotron jumbotron-fluid featured" style={jumbotron?.image && {
    background: `#042E54 url(${hrefFor(jumbotron.image)}) no-repeat center / cover`,
    boxShadow: 'inset rgba(0, 0, 0, .33) 0 20rem 9rem -9rem, inset rgba(0, 0, 0, .25) 0 22rem',
  }}>
    <div className="container"><div className="col-md-7">
      <a href={page.route}>
        <h1 className="h3 fw-bold">{page.metadata.title}</h1>
        {intro && <p dangerouslySetInnerHTML={{ __html: intro }} />}
      </a>
    </div></div>
  </div>;
}

function SolutionVideos({ videos }) {
  return <section className="jumbotron media-row">
    <h2 className="visually-hidden">Videos</h2>
    {videos.map(({ id, title, short }) => <a className="card media" key={id} href={`https://youtu.be/${id}`}>
      <img className="card-img-top" src={`https://img.youtube.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
      <div className="card-block"><h3 className="media-title">{title}</h3>{short && <p className="short">{short}</p>}</div>
    </a>)}
  </section>;
}

function Solution({ page, hrefFor }) {
  const { data, posts } = page;
  return <>
    <SolutionBanner page={page} hrefFor={hrefFor} />
    {data.videos?.length > 0 && <SolutionVideos videos={data.videos} />}
    <div className="container">
      {data.steps?.length > 0 && <section><h2>Getting started with {data.usecase}</h2>
        <ol>{data.steps.map((step) => <li key={step.title}><a href={hrefFor(step.href)}>{step.title}</a> {step.short}</li>)}</ol>
      </section>}
      <div className="row body"><div className="col-md-8"><Body html={page.html} />
        {posts.length > 0 && <><h2>Recent posts</h2><BlogCards posts={posts} /></>}
      </div><aside className="col-md-4">
        {data.articles?.length > 0 && <section><h2 className="h5 fw-bold">Jenkins ♥ {data.usecase} Articles</h2>
          <ul className="ji-dated-list">{data.articles.map(([href, title]) => <li className="post" key={href}>
            <a className="article" href={hrefFor(href)}><h3 className="h6 title">{title}</h3></a>
            <div className="url">{URL.parse(href)?.host}</div>
          </li>)}</ul>
        </section>}
        {data.plugins?.length > 0 && <section><h2 className="h5 fw-bold">{data.usecase} plugins for Jenkins</h2>
          <ul className="ji-dated-list ji-item-list plugins">{data.plugins.map(([href, title, description]) => <li className="post" key={href}>
            <a className="article" href={hrefFor(href)}><h3 className="h6 title">{title}</h3><p className="url">{description}</p></a>
          </li>)}</ul>
        </section>}
        <p><a href={hrefFor('/solutions/')}>All Jenkins use cases</a></p>
      </aside></div>
    </div>
  </>;
}

export const communityKinds = new Set(['events-index', 'sigs-index', 'sig', 'gsodproject', 'solutions-index', 'solution',
  'pipeline-examples', 'feedback-form', 'feedback-thanks']);

export function CommunityContent({ page, hrefFor }) {
  switch (page.kind) {
    case 'events-index': return <Events events={page.events} hrefFor={hrefFor} />;
    case 'sigs-index': return <div className="app-sigs">
      <p>This page lists active Jenkins Special Interest Groups (SIGs). See <a href="https://github.com/jenkinsci/jep/tree/master/jep/4">JEP-4</a> for how to start a SIG.</p>
      {page.sigs.map(({ route, metadata }) => <article className="app-sigs__item" key={route}>
        {metadata.logo && <img src={hrefFor(metadata.logo)} width="96" height="96" style={{ objectFit: 'contain' }} alt="" loading="lazy" />}
        <div><h2><a href={hrefFor(route)}>{metadata.title}</a></h2><p>{metadata.overview}</p><SigLinks links={metadata.links} /></div>
      </article>)}
    </div>;
    case 'sig': return <>
      {page.metadata.logo && <img src={hrefFor(page.metadata.logo)} alt="" width="160" className="img-fluid float-sm-end" />}
      <h2>Overview</h2><p>{page.metadata.overview}</p><SigLinks links={page.metadata.links} />
      <p><a href={hrefFor('/sigs/')}>Back to Jenkins Special Interest Groups</a></p>
      <h2 id="members">Members</h2>
      <SigRoster roster={page.roster} organizations={page.metadata.organizations} hrefFor={hrefFor} />
      <h2 id="description">Description</h2><Body html={page.html} />
    </>;
    case 'gsodproject': return <>
      <p><strong>Goal:</strong> {page.metadata.goal}</p><p><strong>Status:</strong> {page.metadata.status}</p>
      {page.metadata.links?.report && <p><a href={hrefFor(page.metadata.links.report)}>Read the final project report</a></p>}
      <h2>Team</h2><div className="row">
        {page.roster.map(({ title, members }) => <div className="col-md" key={title}>
          <h3>{title}</h3><MemberList members={members} hrefFor={hrefFor} />
        </div>)}
      </div>
      <h2>Details</h2>
      {page.metadata.showGoogleDoc && page.metadata.links?.draft
        ? <p><a href={page.metadata.links.draft}>Read or comment on the proposal in Google Docs</a></p>
        : <Body html={page.html} />}
      <h2>Links</h2><ul>
        {page.metadata.links?.idea && <li><a href={page.metadata.links.idea}>Original GSoD project idea</a></li>}
        <li><a href={hrefFor('/sigs/docs/gsod/')}>Jenkins GSoD page</a></li>
      </ul>
    </>;
    case 'solutions-index': return <div className="app-use-cases">{page.solutions.map(({ key, route, data }) =>
      <a className={`app-use-cases__card ${data.dark ? 'dark' : 'light'}`} key={key} href={hrefFor(route)} style={{ backgroundColor: data.color }}>
        <h2>{data.usecase}</h2><img src={`/images/solution-images/${key}.svg`} alt="" />
      </a>)}</div>;
    case 'solution': return <Solution page={page} hrefFor={hrefFor} />;
    case 'pipeline-examples': return <div className="doc-body">
      <p>These examples come from the Jenkins community’s <a href="https://github.com/jenkinsci/pipeline-examples">Pipeline Examples repository</a>.</p>
      <nav id="toc" className="toc" aria-label="Pipeline examples"><h2>Table of contents</h2><ul>
        {page.examples.map(({ id, title }) => <li key={id}><a href={`#${id}`}>{title}</a></li>)}
      </ul></nav>
      {page.examples.map(({ id, title, html, code }) => <section key={id} id={id}><h2>{title}</h2><Body html={html} />
        {code.map(([name, text]) => <div className="listingblock" key={name}>
          <h3>{name}</h3><pre><code className="language-groovy">{text}</code></pre>
        </div>)}</section>)}
    </div>;
    default: return <Feedback thanks={page.kind === 'feedback-thanks'} />;
  }
}
