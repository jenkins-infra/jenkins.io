const navigation = document.querySelector('.navigation')
if (window.matchMedia('(max-width: 55rem)').matches) navigation.open = false

const versions = document.querySelector('.versions')
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && versions.open) {
    versions.open = false
    versions.querySelector('summary').focus()
  }
})
