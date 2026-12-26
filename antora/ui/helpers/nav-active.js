module.exports = function navActive(item, page) {
  return item.url === page.url || (item.items || []).some((child) => navActive(child, page))
}
