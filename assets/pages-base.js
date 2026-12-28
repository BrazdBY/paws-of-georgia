for (const name of ['pushState', 'replaceState']) {
  const original = history[name].bind(history);
  history[name] = (state, title, url) =>
    original(state, title, /^\/(?!\/)/.test(url) && !(url + '/').startsWith('/paws-of-georgia/') ? '/paws-of-georgia' + url : url);
}
