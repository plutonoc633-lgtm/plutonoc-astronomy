(() => {
  try {
    const pending = JSON.parse(sessionStorage.getItem('plutonoc.navigation.v1') || 'null');
    sessionStorage.removeItem('plutonoc.navigation.v1');
    if (pending?.destination === location.href && typeof pending.title === 'string'
        && Date.now() - pending.at < 10000 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.documentElement.classList.add('page-arriving');
      window.plutonoCPageArrival = pending;
    }
    const url = new URL(location.href), category = url.searchParams.get('category');
    if (['deepsky','sunmoon','planet','nightscape','earth'].includes(category)) {
      url.searchParams.delete('category');
      history.replaceState({...history.state, category}, '', url);
    }
  } catch {}
})();
