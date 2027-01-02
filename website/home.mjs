import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';

export async function loadHome(contentDir, assets, posts) {
  const data = async (name) => parse(await readFile(join(contentDir, `_data/indexpage/${name}.yml`), 'utf8'));
  const [carousel, supporters, contributors] = await Promise.all([
    data('carousel'), data('supporters'), data('thank_you').catch((error) => {
      if (error.code === 'ENOENT') return []; // Populated by the separate contributor stats fetch.
      throw error;
    }),
  ]);
  const highlights = carousel.map((item) => {
    const image = item[':image']?.[':src'];
    if (image) assets.add(image);
    return {
      title: item[':title'], text: item[':intro'], href: item[':href'], image,
      height: item[':image']?.[':height'] ?? '300px',
      cta: item[':call_to_action']?.[':text'], ctaHref: item[':call_to_action']?.[':href'],
    };
  });
  for (const { logo } of supporters) if (logo) assets.add(`images/sponsors/${logo}`);
  assets.add('images/logos/jenkins/jenkins.svg');
  assets.add('images/cdf/cdf-background-wide.jpg');
  return {
    route: '/', source: '_data/indexpage/carousel.yml', kind: 'home', metadata: { title: 'Jenkins' },
    highlights, supporters, contributors, posts: posts.filter(({ kind }) => kind === 'post').slice(0, 9),
  };
}
