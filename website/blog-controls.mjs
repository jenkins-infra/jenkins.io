for (const select of document.querySelectorAll('[data-blog-navigation]')) {
  select.closest('[hidden]').hidden = false;
  select.addEventListener('change', () => location.assign(select.value));
}

const discussion = document.querySelector('#discourse-comments');
if (discussion) {
  const { discourseTopic, discourseUrl } = discussion.dataset;
  window.DiscourseEmbed = {
    discourseUrl: 'https://community.jenkins.io/',
    ...(discourseTopic ? { topicId: discourseTopic } : { discourseEmbedUrl: discourseUrl }),
  };
  const script = document.createElement('script');
  script.src = new URL('javascripts/embed.js', window.DiscourseEmbed.discourseUrl);
  script.async = true;
  document.head.append(script);
}
