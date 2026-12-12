exports.register = function () {
  this.on('beforePublish', ({ uiCatalog }) => {
    // Use the publisher's default permissions instead of copying bind-mounted file metadata.
    for (const file of uiCatalog.getFiles()) {
      if (file.out) delete file.stat
    }
  })
}
