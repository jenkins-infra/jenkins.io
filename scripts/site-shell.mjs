import { enableCodeCopy } from './code-copy.mjs';

enableCodeCopy(document.getElementById('main-content'), navigator.clipboard);

const dark = window.matchMedia('(prefers-color-scheme: dark)');
const updateTheme = () => {
  document.documentElement.dataset.theme = dark.matches ? 'dark' : '';
};
updateTheme();
dark.addEventListener('change', updateTheme);

const icons = document.createElement('script');
icons.type = 'module';
icons.src = 'https://cdnjs.cloudflare.com/ajax/libs/ionicons/7.4.0/ionicons/ionicons.esm.js';
icons.dataset.stencilNamespace = 'ionicons';
document.head.append(icons);

import('https://cdn.jsdelivr.net/npm/@jenkinsci/jenkins-io-components@1.42.0/+esm')
  .catch((error) => console.error('Could not load the Jenkins navigation and footer:', error));
