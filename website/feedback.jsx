import React from 'react';

const form = 'https://docs.google.com/forms/d/e/1FAIpQLSfewAhW-679vSTEaIHYi3K8MV3jmoYg2sXEhjMn1Q-Cg4tnRg';

export function Feedback({ thanks }) {
  if (thanks) return <section>
    <h2>Thank you for your feedback!</h2>
    <p><a id="feedback-return" href="/doc/">Return to the documentation</a></p>
  </section>;
  return <section>
    <h2>Page and Content Feedback</h2>
    <p>The Jenkins community appreciates your feedback on the User Documentation. Required fields are marked below.</p>
    <p><a href={`${form}/viewform`}>Open the feedback form in Google Forms</a></p>
    <form id="documentation-feedback" action={`${form}/formResponse`} method="post" hidden>
      <input type="hidden" name="entry.322173973" />
      <fieldset className="mb-3">
        <legend>Overall, how helpful was the page you were viewing? (required)</legend>
        {['Very helpful', 'Moderately helpful', 'Neutral', 'Not that helpful', 'Unhelpful'].map((label) =>
          <div key={label}><label><input type="radio" name="entry.640207764" value={label} required /> {label}</label></div>)}
      </fieldset>
      <p><label htmlFor="page-improvements">What suggestions do you have to improve this page? (required)</label>
        <textarea className="form-control" rows="4" id="page-improvements" name="entry.1588294104" required /></p>
      <p><label htmlFor="other-area-improvements">What other aspects of the documentation would you like to see improved?</label>
        <textarea className="form-control" rows="4" id="other-area-improvements" name="entry.1858374341" /></p>
      <p><label id="feedback-challenge-label" htmlFor="feedback-challenge">Arithmetic check</label>{' '}
        <input type="text" pattern="[0-9]+" inputMode="numeric" id="feedback-challenge" required /></p>
      <button className="app-button" type="submit">Submit</button>
      <p>Google Forms will confirm whether your feedback was submitted.</p>
    </form>
    <p><a href="https://docs.google.com/spreadsheets/d/1nA8xVOkyKmZ8oTYSLdwjborT0w-BpBNNZT0nxR9deZ8/edit?usp=sharing">See existing feedback</a></p>
  </section>;
}
